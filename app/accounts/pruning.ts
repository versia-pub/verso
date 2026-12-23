import type { Context } from "../kernel/context.ts";
import { defineQueue } from "../jobs/define_queue.ts";
import { dailyPassLeaseMs } from "../jobs/worker.ts";
import {
    type AccountPruneCursor,
    oldRemoteAccountsQuery,
    prunableAccountsQuery,
} from "./pruning_queries.ts";
import { removeRemoteAccounts } from "./remote.ts";

/** How many accounts one batch looks at. */
const accountsPerBatch = 500;

/**
 * Each day, if `remote_status_days` is set, prunes the remote accounts last fetched longer ago than
 * that which nothing here refers to, so those whose statuses were pruned go too.
 */
export const accountPruneQueue = defineQueue({
    name: "remote-accounts-prune",
    every: "day",
    concurrency: 1,
    leaseMs: dailyPassLeaseMs,
    handler: async (ctx) => {
        if (ctx.settings.remoteStatusMs === null) return;

        const before = new Date(ctx.clock.now().getTime() - ctx.settings.remoteStatusMs);
        await pruneRemoteAccounts(ctx, before);
    },
});

/**
 * Prunes every remote account last fetched before `before` that nothing here refers to, a batch to
 * a transaction, and returns how many it deleted.
 */
export const pruneRemoteAccounts = async (ctx: Context, before: Date): Promise<number> => {
    let after: AccountPruneCursor | undefined;
    let total = 0;
    while (true) {
        const { last, removed } = await ctx.transaction((tx) => pruneBatch(tx, before, after));
        total += removed;
        if (last === undefined) return total;

        after = last;
    }
};

/**
 * Deletes the prunable accounts among the next batch after `after`, with their pictures, telling no
 * other instance. Returns the last account looked at, unless there were none, and how many were
 * deleted.
 */
const pruneBatch = async (
    ctx: Context,
    before: Date,
    after: AccountPruneCursor | undefined,
): Promise<{ last: AccountPruneCursor | undefined; removed: number }> => {
    const batch = await oldRemoteAccountsQuery(ctx, before, after, accountsPerBatch).execute();
    const lastRow = batch.at(-1);
    if (lastRow === undefined) return { last: undefined, removed: 0 };

    const accounts = await prunableAccountsQuery(ctx, batch.map((row) => row.id)).execute();
    await removeRemoteAccounts(ctx, accounts);

    // Remote accounts are always fetched, so have a time it was.
    const fetchedAt = lastRow.fetched_at ?? new Date(0);
    return { last: { fetchedAt, id: lastRow.id }, removed: accounts.length };
};
