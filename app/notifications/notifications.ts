/**
 * Notifying local users of what others do: mentions, statuses of accounts they asked to be notified
 * of, boosts, follows, follow requests, likes, reactions, quotes, edits of statuses they boosted or
 * quoted, and of the polls they wrote or voted in ending. Moderators with the `reports` permission
 * are notified of reports local users file.
 *
 * Undoing any of them, or deleting the status, deletes the notification with it. Followers and
 * boosters of a status can be many, so jobs notify them, a batch at a time.
 * @module
 */
import { z } from "zod";
import { findAccount, findAccounts } from "../accounts/account_queries.ts";
import { staffWith } from "../accounts/role_queries.ts";
import { batchesOf } from "../db/batches.ts";
import { followsFrom, notifiedFollowerIds } from "../graph/follow_queries.ts";
import { type FollowEvent, isFollowEvent } from "../graph/events.ts";
import {
    type InteractionReceived,
    isInteractionReceived,
    isLikeEvent,
    isReactionEvent,
    isShareEvent,
} from "../interactions/events.ts";
import { enqueueAll } from "../jobs/job_queries.ts";
import type { JobsTable } from "../jobs/tables.ts";
import { type Handler, PermanentFailure } from "../jobs/worker.ts";
import { hourMs } from "../kernel/clock.ts";
import type { Context, DomainEvent } from "../kernel/context.ts";
import { emit } from "../kernel/events.ts";
import { type Channel, publish } from "../kernel/pubsub.ts";
import { isNoteEdited, isNotePosted, isNoteReceived } from "../notes/events.ts";
import { findNote, mentionsOf, type NoteRow } from "../notes/note_queries.ts";
import { localSharerIds } from "../notes/share_queries.ts";
import { localQuotesOf } from "../notes/thread_queries.ts";
import { threadMutersAmong } from "../notes/thread_mute_queries.ts";
import { isPollEnded, type PollEnded } from "../polls/events.ts";
import { localVoterIds } from "../polls/poll_queries.ts";
import { isReportFiled } from "../reports/events.ts";
import { findReport, findReports, unresolvedReportIdsAbout } from "../reports/report_queries.ts";
import {
    deleteFollowNotifications,
    deleteQuotedUpdates,
    insertNotifications,
    latestGroupKey,
    mentionNotifiedIds,
} from "./notification_queries.ts";
import type { NotificationCreated } from "./events.ts";
import { verdictsOf } from "./policies.ts";
import { saveRequest } from "./policy_queries.ts";
import type { NotificationType } from "./tables.ts";

/** Who was notified, and of which notification. */
export type NotifiedMessage = { readonly accountId: string; readonly notificationId: string };

/** Says a local user was notified, so every process can stream it to them. */
export const notified: Channel<NotifiedMessage> = {
    name: "notifications.created",
    schema: z.object({ accountId: z.string(), notificationId: z.string() }),
};

/** What a notification links, besides who is notified and who did it. */
type Links = {
    readonly noteId?: string;
    readonly shareId?: string;
    readonly likeId?: string;
    readonly reactionId?: string;
    readonly followId?: string;
    readonly reportId?: string;
};

/** The types of notifications that are grouped: Mastodon's, and reactions. */
export const groupedTypes: ReadonlySet<NotificationType> = new Set([
    "favourite",
    "reblog",
    "follow",
    "reaction",
]);

/** Mastodon's limit on how long a group may span. */
const groupSpanHours = 12;

/**
 * The group a new notification of `accountId` goes in: one of its type and status, keyed by the
 * hour it started, which notifications join for 12 hours from then. Types that aren't grouped have
 * none.
 * @see https://github.com/mastodon/mastodon/blob/v4.7.0/app/services/notify_service.rb
 */
const groupOf = async (
    ctx: Context,
    accountId: string,
    type: NotificationType,
    noteId: string | undefined,
    now: Date,
) => {
    if (!groupedTypes.has(type)) return null;

    const prefix = `${type}-${noteId ?? ""}`;
    const hour = Math.floor(now.getTime() / hourMs);
    const latest = await latestGroupKey(ctx, accountId, prefix);
    const started = latest === undefined ? undefined : Number(latest.slice(prefix.length + 1));

    return `${prefix}-${started !== undefined && hour < started + groupSpanHours ? started : hour}`;
};

/**
 * The users of `accountIds` who mute the thread of the status `noteId`, if there is one, and so
 * aren't notified of it.
 */
const mutingThread = async (
    ctx: Context,
    noteId: string | undefined,
    accountIds: readonly string[],
): Promise<Set<string>> => {
    const note = noteId === undefined ? undefined : await findNote(ctx, noteId);

    return note === undefined
        ? new Set()
        : await threadMutersAmong(ctx, note.thread_id, accountIds);
};

/**
 * Notifies each of `accountIds`, local users, of what `fromId` did, unless it is themselves (but a
 * poll's author is told it ended, as on Mastodon), they mute the thread of the status it is about,
 * or their policy drops it. A notification their policy filters isn't grouped, streamed or pushed,
 * and a filtered mention or quote is kept in a request.
 */
const notifyAll = async (
    ctx: Context,
    accountIds: readonly string[],
    type: NotificationType,
    fromId: string,
    links: Links,
) => {
    const now = ctx.clock.now();
    const others = type === "poll" ? accountIds : accountIds.filter((id) => id !== fromId);
    const muting = await mutingThread(ctx, links.noteId, others);
    const unmuted = others.filter((id) => !muting.has(id));
    const verdicts = await verdictsOf(ctx, unmuted, type, fromId, links.noteId);

    const rows = [];
    for (const accountId of unmuted) {
        const verdict = verdicts.get(accountId);
        if (verdict === "drop") continue;

        const filtered = verdict === "filter";
        rows.push({
            id: ctx.ids(),
            account_id: accountId,
            type,
            from_account_id: fromId,
            note_id: links.noteId ?? null,
            share_id: links.shareId ?? null,
            like_id: links.likeId ?? null,
            reaction_id: links.reactionId ?? null,
            follow_id: links.followId ?? null,
            report_id: links.reportId ?? null,
            group_key: filtered ? null : await groupOf(ctx, accountId, type, links.noteId, now),
            filtered,
            created_at: now,
        });
    }

    await insertNotifications(ctx, rows);

    for (const row of rows) {
        if (row.filtered) {
            if ((type === "mention" || type === "quote") && links.noteId !== undefined) {
                await saveRequest(ctx, row.account_id, fromId, links.noteId);
            }
            continue;
        }

        const created: NotificationCreated = {
            type: "notifications.created",
            notificationId: row.id,
            accountId: row.account_id,
            notificationType: type,
            fromId,
        };
        await emit(ctx, created);
        await publish(ctx, notified, { accountId: row.account_id, notificationId: row.id });
    }
};

/** The queue that notifies a status's followers of it, or its boosters of an edit. */
export const notifyQueue = "notify";

/**
 * Some of the local users a job notifies of a status, and of what. Those told of a `quoted_update`
 * are the authors of statuses that quote it.
 */
export const NotifyJob = z.object({
    type: z.enum(["status", "update", "quoted_update"]),
    noteId: z.string(),
    accountIds: z.array(z.string()),
});

/** How many users a job notifies. */
const notifiedPerJob = 100;

/** Queues jobs that notify `accountIds` of the status `noteId`, a batch at a time. */
const notifyLater = async (
    ctx: Context,
    accountIds: readonly string[],
    type: z.infer<typeof NotifyJob>["type"],
    noteId: string,
) => {
    await enqueueAll(
        ctx,
        batchesOf(accountIds, notifiedPerJob).map((batch) => {
            const payload: z.infer<typeof NotifyJob> = { type, noteId, accountIds: batch };
            return { queue: notifyQueue, payload };
        }),
    );
};

/** Notifies the users in the job of its status, unless the status has gone since. */
export const notifyHandler: Handler = async (ctx: Context, job: JobsTable): Promise<void> => {
    const payload = NotifyJob.safeParse(job.payload);
    if (!payload.success) throw new PermanentFailure("The job isn't a notify job");

    const { type, noteId, accountIds } = payload.data;

    await ctx.transaction(async (tx) => {
        const note = await findNote(tx, noteId);
        if (note === undefined) return;

        if (type === "quoted_update") {
            for (const quote of await localQuotesOf(tx, noteId, accountIds)) {
                await deleteQuotedUpdates(tx, quote.account_id, quote.id);
                await notifyAll(tx, [quote.account_id], type, note.account_id, {
                    noteId: quote.id,
                });
            }
            return;
        }

        await notifyAll(tx, accountIds, type, note.account_id, { noteId });
    });
};

/** Notifies the author of `noteId` of what `fromId` did to it, if the status is local. */
const notifyAuthor = async (
    ctx: Context,
    noteId: string,
    type: NotificationType,
    fromId: string,
    links: Links,
) => {
    const note = await findNote(ctx, noteId);
    if (note?.instance_id !== null) return;

    await notifyAll(ctx, [note.account_id], type, fromId, { noteId, ...links });
};

/** The local users that `note` mentions. */
const mentionedLocals = async (ctx: Context, note: NoteRow) => {
    const mentioned = (await mentionsOf(ctx, [note.id])).get(note.id) ?? [];

    return (await findAccounts(ctx, mentioned))
        .filter((account) => account.domain === null)
        .map((account) => account.id);
};

/** Notifies the author of the status that `note` quotes, if it is local. */
const notifyQuoted = async (ctx: Context, note: NoteRow) => {
    if (note.quote_id === null) return;

    const quoted = await findNote(ctx, note.quote_id);
    if (quoted?.instance_id !== null) return;

    await notifyAll(ctx, [quoted.account_id], "quote", note.account_id, { noteId: note.id });
};

/**
 * Notifies the local users a new status mentions, and the author's followers who asked to be
 * notified, unless it is direct, or a reply to someone else. Followers it mentions are notified of
 * the mention only.
 */
const notifyPosted = async (ctx: Context, note: NoteRow) => {
    const mentioned = await mentionedLocals(ctx, note);
    await notifyAll(ctx, mentioned, "mention", note.account_id, { noteId: note.id });
    await notifyQuoted(ctx, note);

    const replyToOther = note.in_reply_to_account_id !== null &&
        note.in_reply_to_account_id !== note.account_id;

    if (note.visibility === "direct" || replyToOther) return;

    const followers = await notifiedFollowerIds(ctx, note.account_id);
    const unmentioned = followers.filter((id) => !mentioned.includes(id));
    await notifyLater(ctx, unmentioned, "status", note.id);
};

/**
 * Notifies the local users an edited status mentions for the first time, and the local users who
 * boosted or quoted it.
 */
const notifyEdited = async (ctx: Context, note: NoteRow) => {
    const alreadyMentioned = await mentionNotifiedIds(ctx, note.id);
    const mentioned = (await mentionedLocals(ctx, note)).filter((id) => !alreadyMentioned.has(id));
    await notifyAll(ctx, mentioned, "mention", note.account_id, { noteId: note.id });

    const sharers = await localSharerIds(ctx, note.id);
    await notifyLater(ctx, sharers, "update", note.id);

    const quoters = new Set((await localQuotesOf(ctx, note.id)).map((quote) => quote.account_id));
    await notifyLater(ctx, [...quoters], "quoted_update", note.id);
};

/**
 * Notifies a local followee of a follow request, or of a follow. Accepting a request deletes its
 * notification instead of notifying of a follow they approved, like Mastodon. A follow that ended
 * is already gone, with its notification.
 */
const notifyFollow = async (ctx: Context, event: FollowEvent) => {
    const followee = await findAccount(ctx, event.followeeId);
    const [follow] = await followsFrom(ctx, event.followerId, [event.followeeId]);

    if (followee?.domain !== null || follow === undefined) return;

    if (event.type === "graph.follow_requested") {
        await notifyAll(ctx, [followee.id], "follow_request", event.followerId, {
            followId: follow.id,
        });
        return;
    }

    if (await deleteFollowNotifications(ctx, follow.id)) return;
    await notifyAll(ctx, [followee.id], "follow", event.followerId, { followId: follow.id });
};

/** Notifies of a new status, or of an edit. */
const notifyOfNote = async (ctx: Context, noteId: string, edited: boolean) => {
    const note = await findNote(ctx, noteId);
    if (note === undefined) return;

    await (edited ? notifyEdited(ctx, note) : notifyPosted(ctx, note));
};

/** Notifies the local author of a poll that ended, and the local users who voted in it. */
const notifyEnded = async (ctx: Context, event: PollEnded) => {
    const note = await findNote(ctx, event.noteId);
    if (note === undefined) return;

    const voters = await localVoterIds(ctx, event.pollId);
    const notified = note.instance_id === null ? [note.account_id, ...voters] : voters;
    await notifyAll(ctx, notified, "poll", note.account_id, { noteId: note.id });
};

/** How many moderators are read at a time. */
const moderatorsPerPage = 100;

/**
 * Notifies the moderators with the `reports` permission of a report a local user filed, unless
 * another report of the account by a local user is unresolved, since they were told of that one.
 */
const notifyReported = async (ctx: Context, reportId: string) => {
    const report = await findReport(ctx, reportId);
    if (report === undefined || report.account_id === null) return;

    const others = (await unresolvedReportIdsAbout(ctx, report.target_account_id))
        .filter((id) => id !== report.id);
    if ((await findReports(ctx, others)).some((other) => other.instance_id === null)) return;

    for (let offset = 0;; offset += moderatorsPerPage) {
        const { ids } = await staffWith(ctx, "reports", { offset, limit: moderatorsPerPage });
        await notifyAll(ctx, ids, "admin.report", report.account_id, { reportId });

        if (ids.length < moderatorsPerPage) return;
    }
};

/** What notifies of an interaction, and what it links, by its kind. */
const interacted = {
    like: (id: string) => ["favourite", { likeId: id }],
    share: (id: string) => ["reblog", { shareId: id }],
    reaction: (id: string) => ["reaction", { reactionId: id }],
} as const satisfies Record<string, (id: string) => readonly [NotificationType, Links]>;

/** A like, boost or reaction: its kind and id, who made it, and what it is to. */
type Interaction = Pick<InteractionReceived, "kind" | "id" | "accountId" | "noteId">;

/** The like, boost or reaction an event says was made, by a local user or a remote one. */
const interactionOf = (event: DomainEvent): Interaction | undefined => {
    if (isInteractionReceived(event)) return event;

    if (isLikeEvent(event) && event.type === "interactions.liked") {
        const { likeId: id, accountId, noteId } = event;
        return { kind: "like", id, accountId, noteId };
    }
    if (isShareEvent(event) && event.type === "interactions.shared") {
        const { shareId: id, accountId, noteId } = event;
        return { kind: "share", id, accountId, noteId };
    }
    if (isReactionEvent(event) && event.type === "interactions.reacted") {
        const { reactionId: id, accountId, noteId } = event;
        return { kind: "reaction", id, accountId, noteId };
    }
};

/**
 * Notifies local users of what others did, local or remote. Remote statuses Verso fetched notify no
 * one, since they are often old, and their instances didn't send them to Verso's users.
 */
export const notifyOf = async (ctx: Context, event: DomainEvent): Promise<void> => {
    if (isFollowEvent(event)) return await notifyFollow(ctx, event);

    const interaction = interactionOf(event);
    if (interaction !== undefined) {
        const [type, links] = interacted[interaction.kind](interaction.id);
        return await notifyAuthor(ctx, interaction.noteId, type, interaction.accountId, links);
    }

    if (isNotePosted(event) || isNoteEdited(event)) {
        return await notifyOfNote(ctx, event.noteId, isNoteEdited(event));
    }
    if (isNoteReceived(event) && !event.fetched) {
        return await notifyOfNote(ctx, event.noteId, event.edited);
    }
    if (isPollEnded(event)) return await notifyEnded(ctx, event);
    if (isReportFiled(event)) return await notifyReported(ctx, event.reportId);
};
