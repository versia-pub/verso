import type { Context } from "../kernel/context.ts";
import { defineQueue } from "../jobs/define_queue.ts";
import { dailyPassLeaseMs } from "../jobs/worker.ts";
import {
    type CardPruneCursor,
    clearCardImages,
    deleteUnusedCards,
    oldCardsQuery,
} from "./pruning_queries.ts";

/** How many cards one batch looks at. */
const cardsPerBatch = 500;

/** What pruning did: how many cards it deleted, and how many others lost their image. */
export type CardsPruned = { deleted: number; cleared: number };

/**
 * Each day, if `preview_card_days` is set, prunes the preview cards whose page was fetched longer
 * ago than that, and their images.
 */
export const cardPruneQueue = defineQueue({
    name: "preview-cards-prune",
    every: "day",
    concurrency: 1,
    leaseMs: dailyPassLeaseMs,
    handler: async (ctx) => {
        if (ctx.settings.previewCardMs === null) return;

        const before = new Date(ctx.clock.now().getTime() - ctx.settings.previewCardMs);
        await pruneCards(ctx, before);
    },
});

/**
 * Prunes the cards whose page was fetched before `before`, a batch to a transaction: deletes those
 * that nothing uses, and takes the images off the rest. Returns how many of each.
 */
export const pruneCards = async (ctx: Context, before: Date): Promise<CardsPruned> => {
    let after: CardPruneCursor | undefined;
    const total: CardsPruned = { deleted: 0, cleared: 0 };

    while (true) {
        const { last, deleted, cleared } = await ctx.transaction((tx) =>
            pruneBatch(tx, before, after)
        );

        total.deleted += deleted;
        total.cleared += cleared;
        if (last === undefined) return total;

        after = last;
    }
};

/**
 * Prunes the next batch after `after`. Returns the last card looked at, unless there were none, and
 * what it pruned.
 */
const pruneBatch = async (
    ctx: Context,
    before: Date,
    after: CardPruneCursor | undefined,
): Promise<CardsPruned & { last: CardPruneCursor | undefined }> => {
    const batch = await oldCardsQuery(ctx, before, after, cardsPerBatch).execute();
    const lastRow = batch.at(-1);
    if (lastRow === undefined) return { last: undefined, deleted: 0, cleared: 0 };

    const ids = batch.map((row) => row.id);
    const deleted = await deleteUnusedCards(ctx, ids, before);
    const cleared = await clearCardImages(ctx, ids, before);

    return { last: { fetchedAt: lastRow.fetched_at, id: lastRow.id }, deleted, cleared };
};
