import { lockKey } from "../db/locking.ts";
import type { Context } from "../kernel/context.ts";
import { defineQueue } from "../jobs/define_queue.ts";
import { dailyPassLeaseMs } from "../jobs/worker.ts";
import {
    oldRemoteNotesQuery,
    prunableNoteIds,
    type PruneCursor,
    uncountPrunedAuthors,
} from "./pruning_queries.ts";
import { deleteNotes, notesAmongQuery, uncountRepliesAmong } from "./removal_queries.ts";
import { uncountSharesAmong } from "./share_queries.ts";

/** How many statuses one batch looks at. */
const notesPerBatch = 500;

/** How old the statuses a pass prunes are, and whether it keeps followed accounts'. */
export type Pruning = {
    readonly before: Date;
    readonly keepFollowed: boolean;
};

/**
 * Each day, if `remote_status_days` is set, prunes the remote statuses older than that, keeping
 * those by accounts local users follow.
 */
export const pruneQueue = defineQueue({
    name: "remote-statuses-prune",
    every: "day",
    concurrency: 1,
    leaseMs: dailyPassLeaseMs,
    handler: async (ctx) => {
        if (ctx.settings.remoteStatusMs === null) return;

        const before = new Date(ctx.clock.now().getTime() - ctx.settings.remoteStatusMs);
        await pruneRemoteNotes(ctx, { before, keepFollowed: true });
    },
});

/**
 * Prunes every remote status `pruning` covers, a batch to a transaction, and returns how many it
 * deleted, not counting the boosts deleted with them.
 */
export const pruneRemoteNotes = async (ctx: Context, pruning: Pruning): Promise<number> => {
    let after: PruneCursor | undefined;
    let total = 0;

    while (true) {
        const { last, removed } = await ctx.transaction((tx) => pruneBatch(tx, pruning, after));
        total += removed;
        if (last === undefined) return total;

        after = last;
    }
};

/**
 * Deletes the prunable statuses among the next batch after `after`, decrementing the reply and
 * boost counts of the statuses they replied to and boosted, and the status counts of their authors
 * and of the authors of the boosts deleted with them, so that one fetched again isn't counted
 * twice. Returns the last status looked at, unless there were none, and how many were deleted.
 */
const pruneBatch = async (
    ctx: Context,
    pruning: Pruning,
    after: PruneCursor | undefined,
): Promise<{ last: PruneCursor | undefined; removed: number }> => {
    // Two passes at once would select the same statuses and both lower the counts.
    await lockKey(ctx.db, pruneQueue.name);

    const batch = await oldRemoteNotesQuery(ctx, pruning.before, after, notesPerBatch).execute();
    const lastRow = batch.at(-1);
    if (lastRow === undefined) return { last: undefined, removed: 0 };

    const ids = await prunableNoteIds(
        ctx,
        batch.map((row) => row.id),
        pruning.before,
        pruning.keepFollowed,
    );
    if (ids.length > 0) {
        const notes = notesAmongQuery(ctx, ids);
        await uncountRepliesAmong(ctx, notes);
        await uncountSharesAmong(ctx, notes);
        await uncountPrunedAuthors(ctx, notes);
        await deleteNotes(ctx, ids);
    }

    return { last: { createdAt: lastRow.created_at, id: lastRow.id }, removed: ids.length };
};
