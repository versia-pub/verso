/**
 * Statuses, local or remote: posting and editing them, who may see them, and deleting them.
 * @module
 */
import { v0_7 } from "@versia/protocol";
import { type AccountRow, findAccount } from "../accounts/account_queries.ts";
import { countNote } from "../accounts/count_queries.ts";
import { findAccountByAddress, parseAddress } from "../accounts/addresses.ts";
import { accountUrl } from "../accounts/render.ts";
import type { TextFormat } from "../accounts/tables.ts";
import type { Visibility } from "../kernel/visibility.ts";
import { setNoteEmojis, usableEmojiIds } from "../emojis/emoji_queries.ts";
import { fetchBudget } from "../federation/resolver.ts";
import { NotFound, Unprocessable, ValidationFailed } from "../http/errors.ts";
import type { Context } from "../kernel/context.ts";
import { emit } from "../kernel/events.ts";
import { type Found, type Mention, renderText, scanText } from "../kernel/markup.ts";
import {
    attach,
    attachedTo,
    type AttachmentChange,
    changesAttachments,
    reattach,
} from "../media/attachments.ts";
import { pollOf } from "../polls/poll_queries.ts";
import { addPoll, changePoll, changesPoll, checkPollEdit, type PollDraft } from "../polls/polls.ts";
import type { NoteEdited, NotePosted } from "./events.ts";
import {
    countReply,
    findNote,
    insertNote,
    keepVersion,
    type NoteRow,
    updateNote,
} from "./note_queries.ts";
import { quotableNote } from "./quotes.ts";
import { countShare } from "./share_queries.ts";
import { visibleOriginal } from "./visibility.ts";

/**
 * Counts a status that its author posted, or uncounts one they deleted. A direct status isn't
 * counted, and only a public or unlisted status is counted as a reply, so the counts don't reveal
 * statuses that others can't see. A boost is counted as the author's status, and as a boost of the
 * status it boosts.
 */
export const countPosted = async (
    ctx: Context,
    note: Pick<
        NoteRow,
        "account_id" | "visibility" | "created_at" | "in_reply_to_id" | "reblog_of_id"
    >,
    by: 1 | -1,
): Promise<void> => {
    if (note.visibility !== "direct") await countNote(ctx, note.account_id, by, note.created_at);

    const listed = note.visibility === "public" || note.visibility === "unlisted";
    if (listed && note.in_reply_to_id !== null) await countReply(ctx, note.in_reply_to_id, by);
    if (note.reblog_of_id !== null) await countShare(ctx, note.reblog_of_id, by);
};

/**
 * What a local user posts. Without a visibility, sensitivity or language, the user's defaults
 * apply.
 */
export type Draft = {
    readonly text: string;
    readonly format: TextFormat;
    /** Empty for none. A status with a content warning is sensitive. */
    readonly spoilerText: string;
    readonly visibility?: Visibility;
    readonly sensitive?: boolean;
    readonly language?: string;
    /** The status it replies to, which its author must be able to see. */
    readonly inReplyToId?: string;
    /** The status it quotes, which {@link quotableNote} decides its author may quote. */
    readonly quotedStatusId?: string;
    /** The uploads attached to it, in order, which {@link attach} validates. */
    readonly mediaIds?: readonly string[];
    readonly poll?: PollDraft;
};

/** The visibilities from the narrowest to the widest. */
const widths: readonly Visibility[] = ["direct", "private", "unlisted", "public"];

const mentionKey = (mention: Mention) => `${mention.username}@${mention.domain}`.toLowerCase();

/** How long posting may spend looking up the users it mentions. */
const mentionsMs = 15_000;

/**
 * The accounts that `mentions` refer to, by {@link mentionKey}, fetching remote users if Verso
 * doesn't have them, from one shared budget, so a post can't make Verso fetch without end. Mentions
 * of nonexistent or suspended accounts are dropped, left as plain text, and so are those beyond the
 * number of accounts the settings allow.
 */
const mentioned = async (ctx: Context, mentions: readonly Mention[]) => {
    const budget = fetchBudget(20, ctx.clock.now().getTime() + mentionsMs);
    const accounts = new Map<string, AccountRow>();

    for (const mention of mentions) {
        const key = mentionKey(mention);
        if (accounts.has(key)) continue;
        if (accounts.size >= ctx.settings.mentions) break;

        const { username, domain } = mention;
        const address = parseAddress(ctx, domain === null ? username : `${username}@${domain}`);
        const row = address && await findAccountByAddress(ctx, address, { fetch: true, budget });
        if (row && row.suspended_at === null) accounts.set(key, row);
    }

    return accounts;
};

/** A local user's text as HTML, linking the mentions of `accounts`, found by {@link mentioned}. */
const renderDraft = (
    ctx: Context,
    text: string,
    format: TextFormat,
    accounts: ReadonlyMap<string, AccountRow>,
) => renderText(text, format, {
    mention: (mention) => {
        const row = accounts.get(mentionKey(mention));
        if (row === undefined) return undefined;

        // Versia peers find the account by its reference, not by the link.
        const id = row.domain === null ? row.id : row.remote_id;

        return {
            url: accountUrl(ctx, row),
            reference: id === null
                ? undefined
                : v0_7.formatReference({ host: row.domain ?? ctx.urls.domain, id }),
        };
    },
    hashtag: (tag) => ctx.urls.url`/tags/${tag.toLowerCase()}`,
});

/**
 * Links the custom emojis named in a local status's text, as `found`, and in its content warning
 * and poll options, that its author may use, replacing the ones it linked before.
 */
const useEmojis = async (
    ctx: Context,
    note: NoteRow,
    found: Found,
    spoilerText: string,
    options: readonly string[],
) => {
    const shortcodes = new Set([
        ...found.shortcodes,
        ...[spoilerText, ...options].flatMap((text) => scanText(text, "text/plain").shortcodes),
    ]);
    await setNoteEmojis(ctx, note.id, await usableEmojiIds(ctx, note.account_id, [...shortcodes]));
};

/** A draft with the accounts it mentions looked up, ready to post. */
export type PreparedDraft = {
    readonly draft: Draft;
    readonly found: Found;
    readonly accounts: ReadonlyMap<string, AccountRow>;
};

/**
 * Checks `draft`, and looks up the users it mentions, outside any transaction, as that can mean
 * fetching from remote instances.
 */
export const prepareDraft = async (ctx: Context, draft: Draft): Promise<PreparedDraft> => {
    const found = scanText(draft.text, draft.format);

    return { draft, found, accounts: await mentioned(ctx, found.mentions) };
};

/**
 * Posts the status `prepared` by `accountId`, a local user, in `ctx`'s transaction, and counts it.
 * Returns `undefined` if the status it replies to doesn't exist or `accountId` may not see it.
 * Throws {@link NotFound} if the status it quotes can't be quoted by them. A status that quotes a
 * private one is private too, and a direct one may only quote a status by a user it mentions, or
 * its own author.
 */
export const insertDraft = async (
    ctx: Context,
    accountId: string,
    { draft, found, accounts }: PreparedDraft,
): Promise<NoteRow | undefined> => {
    const author = await findAccount(ctx, accountId);
    if (author === undefined) throw new Error(`Account ${accountId} doesn't exist`);

    const replyTo = draft.inReplyToId;
    const parent = replyTo === undefined
        ? undefined
        : await visibleOriginal(ctx, replyTo, accountId);
    if (replyTo !== undefined && parent === undefined) return undefined;

    const quoted = draft.quotedStatusId === undefined
        ? undefined
        : await quotableNote(ctx, accountId, draft.quotedStatusId);
    if (draft.quotedStatusId !== undefined && quoted === undefined) {
        throw new NotFound("The post you are trying to quote does not appear to exist.");
    }

    const chosen = draft.visibility ?? author.default_visibility;
    // A silenced user's public statuses are unlisted.
    const requested = chosen === "public" && author.silenced_at !== null ? "unlisted" : chosen;
    // A quote is no wider than the status it quotes.
    const visibility = quoted !== undefined &&
            widths.indexOf(quoted.visibility) < widths.indexOf(requested)
        ? quoted.visibility
        : requested;
    if (
        visibility === "direct" && quoted !== undefined && quoted.account_id !== accountId &&
        ![...accounts.values()].some((row) => row.id === quoted.account_id)
    ) {
        throw new Unprocessable("Cannot quote a non-mentioned user in a Private Mention post.");
    }

    const html = renderDraft(ctx, draft.text, draft.format, accounts);
    const note = await insertNote(
        ctx,
        {
            id: ctx.ids(),
            account_id: accountId,
            instance_id: null,
            remote_id: null,
            visibility,
            content: draft.text,
            content_format: draft.format,
            content_html: html,
            spoiler_text: draft.spoilerText,
            sensitive: draft.spoilerText !== "" ||
                (draft.sensitive ?? author.default_sensitive),
            language: draft.language ?? (author.default_language || null),
            in_reply_to_id: parent?.id ?? null,
            in_reply_to_account_id: parent?.account_id ?? null,
            quote_id: quoted?.id ?? null,
            created_at: ctx.clock.now(),
            edited_at: null,
        },
        [...accounts.values()].map((row) => row.id),
        found.hashtags,
    );
    await useEmojis(ctx, note, found, draft.spoilerText, draft.poll?.options ?? []);
    await attach(ctx, accountId, note.id, draft.mediaIds ?? []);
    if (draft.poll) await addPoll(ctx, note.id, draft.poll);

    await countPosted(ctx, note, 1);

    const event: NotePosted = { type: "notes.posted", noteId: note.id };
    await emit(ctx, event);

    return note;
};

/**
 * Posts a status by `accountId`, a local user, and counts it, as {@link prepareDraft} and
 * {@link insertDraft} do. Returns `undefined` if the status it replies to doesn't exist or
 * `accountId` may not see it.
 */
export const postNote = async (
    ctx: Context,
    accountId: string,
    draft: Draft,
): Promise<NoteRow | undefined> => {
    const prepared = await prepareDraft(ctx, draft);
    return await ctx.transaction((tx) => insertDraft(tx, accountId, prepared));
};

/** What a local user changes in a status. Omitted fields stay as they were. */
export type Edit = {
    readonly text: string;
    readonly format?: TextFormat;
    /** Empty for none. A status with a content warning is sensitive. */
    readonly spoilerText?: string;
    readonly sensitive?: boolean;
    readonly language?: string;
    /**
     * The uploads to attach in place of its current media, in order, which {@link attach}
     * validates.
     */
    readonly mediaIds?: readonly string[];
    /** Changes to the descriptions of the media attached after the edit. */
    readonly mediaChanges?: readonly AttachmentChange[];
    /** A poll with the end and hidden totals to change to, as {@link checkPollEdit} allows. */
    readonly poll?: PollDraft | null;
};

/**
 * Edits a status written by `accountId`, a local user, and looks up the mentioned users again, as
 * posting does. The previous version is saved in its edit history. Returns the status as it is now,
 * or `undefined` if it isn't theirs or is a boost, which has nothing to edit. A status left
 * unchanged isn't marked as edited or sent again. An edit that adds or removes a poll, or changes
 * its options, is refused with `Unprocessable`. Blank text is refused unless the status keeps media
 * or quotes one.
 */
export const editNote = async (
    ctx: Context,
    accountId: string,
    noteId: string,
    edit: Edit,
): Promise<NoteRow | undefined> => {
    const before = await findNote(ctx, noteId);
    if (before?.account_id !== accountId || before.reblog_of_id !== null) return undefined;

    const format = edit.format ?? before.content_format;
    const found = scanText(edit.text, format);
    const accounts = await mentioned(ctx, found.mentions);

    return await ctx.transaction(async (tx) => {
        // Unless it was deleted in the meantime.
        const note = await findNote(tx, noteId);
        if (note === undefined) return undefined;

        const spoilerText = edit.spoilerText ?? note.spoiler_text;
        const changes = {
            content: edit.text,
            content_format: format,
            spoiler_text: spoilerText,
            // A content warning sent without an explicit sensitivity makes the status sensitive.
            sensitive: spoilerText !== "" ||
                (edit.sensitive ?? (edit.spoilerText === undefined && note.sensitive)),
            language: edit.language ?? note.language,
        };
        const media = await attachedTo(tx, note.id);
        const mediaChanges = edit.mediaChanges ?? [];
        const mediaAfter = edit.mediaIds?.length ?? media.length;
        if (edit.text.trim() === "" && mediaAfter === 0 && note.quote_id === null) {
            throw new ValidationFailed({ "body.status": ["Can't be blank without attachments"] });
        }

        const poll = await pollOf(tx, note.id);
        checkPollEdit(tx, poll, edit.poll);

        const same = changes.content === note.content &&
            changes.content_format === note.content_format &&
            changes.spoiler_text === note.spoiler_text && changes.sensitive === note.sensitive &&
            changes.language === note.language &&
            !changesAttachments(media, edit.mediaIds, mediaChanges) &&
            !changesPoll(tx, poll, edit.poll);
        if (same) return note;

        await keepVersion(tx, note);
        await updateNote(
            tx,
            note.id,
            {
                ...changes,
                content_html: renderDraft(tx, edit.text, format, accounts),
                edited_at: tx.clock.now(),
            },
            [...accounts.values()].map((row) => row.id),
            found.hashtags,
        );
        await reattach(tx, accountId, note.id, edit.mediaIds, mediaChanges);
        await changePoll(tx, poll, edit.poll);
        const options = (await pollOf(tx, note.id))?.options.map((option) => option.title);
        await useEmojis(tx, note, found, spoilerText, options ?? []);

        const event: NoteEdited = { type: "notes.edited", noteId: note.id };
        await emit(tx, event);

        return await findNote(tx, note.id);
    });
};
