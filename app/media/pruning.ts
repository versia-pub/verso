/**
 * Pruning the files cached for remote attachments: those cached longer ago than `remote_media_days`
 * are removed, and the media proxy fetches them again if anyone asks for them. Avatars, headers and
 * custom emojis stay cached until nothing uses them.
 * @module
 */
import { defineQueue } from "../jobs/define_queue.ts";
import { dailyPassLeaseMs } from "../jobs/worker.ts";
import type { Context } from "../kernel/context.ts";
import { enqueueFileCleanup } from "./cleanup.ts";
import { oldCachedQuery, uncacheMedia } from "./pruning_queries.ts";

/** How many media one batch prunes. */
const mediaPerBatch = 500;

/** Each day, prunes the files of remote attachments cached more than `remote_media_days` ago. */
export const mediaPruneQueue = defineQueue({
    name: "remote-media-prune",
    every: "day",
    concurrency: 1,
    leaseMs: dailyPassLeaseMs,
    handler: async (ctx) => {
        const before = new Date(ctx.clock.now().getTime() - ctx.settings.remoteMediaMs);
        await pruneRemoteMedia(ctx, before);
    },
});

/**
 * Prunes the files of the remote attachments cached before `before`, a batch to a transaction.
 * Returns how many attachments it marked as not cached.
 */
export const pruneRemoteMedia = async (ctx: Context, before: Date): Promise<number> => {
    let total = 0;

    while (true) {
        const { found, cleared } = await ctx.transaction((tx) => pruneBatch(tx, before));
        total += cleared;

        // Not `cleared`, which is also lower when another pass got to some of the batch first.
        if (found < mediaPerBatch) return total;
    }
};

/**
 * Prunes a batch of what was cached before `before`, and queues the removal of the files it
 * stopped using. Pruned media is no longer cached, so the next batch doesn't find it again. Returns
 * how many it found, and how many of those it marked as not cached.
 */
const pruneBatch = async (
    ctx: Context,
    before: Date,
): Promise<{ found: number; cleared: number }> => {
    const batch = await oldCachedQuery(ctx, before, mediaPerBatch).execute();
    if (batch.length === 0) return { found: 0, cleared: 0 };

    const cleared = await uncacheMedia(ctx, batch.map((row) => row.id), before);
    await enqueueFileCleanup(ctx, batch.flatMap((row) => [row.sha256, row.preview_sha256]));

    return { found: batch.length, cleared };
};
