/**
 * Reactions to statuses, each with an emoji: a Unicode one, or a custom one, which local users take
 * from the local instance's emojis. A user reacts to a status with each emoji once, and with as
 * many emojis as they like.
 * @see https://versia.pub/extensions/reactions
 * @module
 */
import { z } from "zod";
import { batchesOf } from "../db/batches.ts";
import { usableEmojiIds } from "../emojis/emoji_queries.ts";
import { keepRemoteEmojis, type RemoteEmoji } from "../emojis/emojis.ts";
import { defineQueue } from "../jobs/define_queue.ts";
import { enqueueAll } from "../jobs/job_queries.ts";
import type { Context, Subscriber } from "../kernel/context.ts";
import { emit } from "../kernel/events.ts";
import { findNote, type NoteRow } from "../notes/note_queries.ts";
import { visibleNote, visibleOriginal } from "../notes/visibility.ts";
import type { InteractionReceived, ReactionEvent } from "./events.ts";
import {
    deleteReaction,
    deleteReactionById,
    deleteReactionsWith,
    findRemoteReaction,
    insertReaction,
    insertRemoteReaction,
    type ReactionEmoji,
} from "./reaction_queries.ts";

/** An emoji newer than V8's Unicode data: a character reserved for emoji, with any skin tone. */
const NEW_EMOJI = /^[\p{Extended_Pictographic}&&\p{Unassigned}]\p{Emoji_Modifier}?$/v;

/** Emoji 17's combinations of older emoji: ballet dancers, and skin tones for pairs of people. */
const NEW_SEQUENCE =
    /^(?:🧑\p{Emoji_Modifier}?\u{200D}🩰|[👯🤼]\p{Emoji_Modifier}(?:\u{200D}[♀♂]\u{FE0F})?|([👨👩🧑])\p{Emoji_Modifier}\u{200D}[🐰\u{1FAEF}]\u{200D}\1\p{Emoji_Modifier})$/u;

/** Whether `text` is one emoji Unicode recommends for general interchange, with any skin tone. */
export const isUnicodeEmoji = (text: string): boolean =>
    /^\p{RGI_Emoji}$/v.test(text) || NEW_EMOJI.test(text) || NEW_SEQUENCE.test(text);

/**
 * The emoji a local user names to react with: a Unicode emoji, or one of the local instance's
 * custom emojis by its shortcode, such as `blobcat`, or `undefined` if it is neither.
 */
export const reactionEmoji = async (
    ctx: Context,
    name: string,
): Promise<ReactionEmoji | undefined> => {
    if (/^[A-Za-z0-9_-]+$/u.test(name)) {
        // Only global ones, so that each reaction's name is one emoji.
        const [id] = await usableEmojiIds(ctx, null, [name]);
        return id === undefined ? undefined : { text: null, emoji_id: id };
    }

    return isUnicodeEmoji(name) ? { text: name, emoji_id: null } : undefined;
};

/** The result of reacting to a status, or undoing it: the status, or why there is none. */
export type ReactionResult =
    | NoteRow
    /** There is no such status, or the account may not see it. */
    | "missing"
    /** The emoji is neither Unicode nor the local instance's. */
    | "unknown emoji";

/**
 * Reacts to a status for `accountId`, a local user, or to the status a boost boosts, with the emoji
 * `name`, unless it already has. Returns the status as it is now.
 */
export const react = (
    ctx: Context,
    accountId: string,
    noteId: string,
    name: string,
): Promise<ReactionResult> =>
    ctx.transaction(async (tx) => {
        const note = await visibleOriginal(tx, noteId, accountId);
        if (note === undefined) return "missing";

        const emoji = await reactionEmoji(tx, name);
        if (emoji === undefined) return "unknown emoji";

        const added = await insertReaction(tx, accountId, note.id, emoji);
        if (added) {
            const event: ReactionEvent = {
                type: "interactions.reacted",
                reactionId: added.id,
                accountId,
                noteId: note.id,
            };
            await emit(tx, event);
        }

        return note;
    });

/**
 * Undoes `accountId`'s reaction to a status, or to the status a boost boosts, with the emoji
 * `name`. Returns the status as it is now. As with likes, a status that was reacted to can be
 * undone even if the account may no longer see it, and one that wasn't only if it may.
 */
export const unreact = (
    ctx: Context,
    accountId: string,
    noteId: string,
    name: string,
): Promise<ReactionResult> =>
    ctx.transaction(async (tx) => {
        const reacted = (await findNote(tx, noteId))?.reblog_of_id ?? noteId;

        const emoji = await reactionEmoji(tx, name);
        const removed = emoji && await deleteReaction(tx, accountId, reacted, emoji);
        if (removed === undefined) {
            const note = await visibleNote(tx, reacted, accountId);
            if (note === undefined) return "missing";
            return emoji === undefined ? "unknown emoji" : note;
        }

        const event: ReactionEvent = {
            type: "interactions.unreacted",
            reactionId: removed.id,
            accountId,
            noteId: reacted,
        };
        await emit(tx, event);

        return await findNote(tx, reacted) ?? "missing";
    });

/** The reactions a job tells of, with who made each and what they were to. */
export const UndoneReactionsJob = z.object({
    reactions: z.array(z.object({ id: z.string(), accountId: z.string(), noteId: z.string() })),
});

/** The queue that tells of local users' reactions undone with their deleted emoji. */
export const undoneReactionsQueue = defineQueue({
    name: "undone-reactions",
    payload: UndoneReactionsJob,
    concurrency: 2,
    handler: (ctx, payload) => tellOfUndoneReactions(ctx, payload),
});

/** How many undone reactions a job tells of. */
const undonePerJob = 100;

/**
 * Undoes local users' reactions with a local emoji that is being deleted, as if they had undone
 * them, so remote instances are sent Deletes. They are deleted with the emoji, and jobs tell of
 * them a batch at a time, so an emoji many reacted with can be deleted at once.
 */
export const undoReactionsWithDeletedEmoji: Subscriber = {
    "emojis.deleted": async (ctx, event) => {
        const reactions = await deleteReactionsWith(ctx, event.emojiId);
        await enqueueAll(
            ctx,
            batchesOf(reactions, undonePerJob).map((batch) => {
                return undoneReactionsQueue.job({
                    reactions: batch.map((reaction) => ({
                        id: reaction.id,
                        accountId: reaction.account_id,
                        noteId: reaction.note_id,
                    })),
                });
            }),
        );
    },
};

/** Tells of the undone reactions in the job, as if their users had undone them. */
const tellOfUndoneReactions = async (
    ctx: Context,
    payload: z.infer<typeof UndoneReactionsJob>,
): Promise<void> => {
    await ctx.transaction(async (tx) => {
        for (const reaction of payload.reactions) {
            const undone: ReactionEvent = {
                type: "interactions.unreacted",
                reactionId: reaction.id,
                accountId: reaction.accountId,
                noteId: reaction.noteId,
            };
            await emit(tx, undone);
        }
    });
};

/** A remote reaction, as Verso stores it. */
export type RemoteReaction = {
    readonly accountId: string;
    readonly noteId: string;
    /** A Unicode emoji, or one of the remote instance's custom emojis. */
    readonly emoji: string | RemoteEmoji;
    readonly instanceId: string;
    readonly remoteId: string;
    readonly createdAt: Date;
};

/**
 * Stores a remote reaction, with its custom emoji, and emits it, unless Verso has it, or the
 * account already reacts to the status with that emoji.
 */
export const keepRemoteReaction = async (ctx: Context, reaction: RemoteReaction): Promise<void> => {
    const { emoji } = reaction;
    const [emojiId] = typeof emoji === "string"
        ? []
        : await keepRemoteEmojis(ctx, reaction.instanceId, [emoji]);

    const id = ctx.ids();
    const added = await insertRemoteReaction(ctx, {
        id,
        account_id: reaction.accountId,
        note_id: reaction.noteId,
        text: typeof emoji === "string" ? emoji : null,
        emoji_id: emojiId ?? null,
        instance_id: reaction.instanceId,
        remote_id: reaction.remoteId,
        created_at: reaction.createdAt,
    });
    if (!added) return;

    const event: InteractionReceived = {
        type: "interactions.received",
        kind: "reaction",
        id,
        accountId: reaction.accountId,
        noteId: reaction.noteId,
    };
    await emit(ctx, event);
};

/** Undoes a remote reaction, which a Delete said is gone, if Verso has it. */
export const undoRemoteReaction = async (
    ctx: Context,
    instanceId: string,
    remoteId: string,
): Promise<void> => {
    const reaction = await findRemoteReaction(ctx, instanceId, remoteId);
    if (reaction) await deleteReactionById(ctx, reaction.id);
};
