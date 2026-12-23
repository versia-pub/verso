/**
 * Pruning the files cached for remote attachments: those cached longer ago than `remote_media_days`
 * are removed, and the media proxy fetches them again if anyone asks for them. Avatars, headers and
 * custom emojis stay cached until nothing uses them.
 * @module
 */
import { z } from "zod";
import { defineQueue } from "../jobs/define_queue.ts";
import type { Context } from "../kernel/context.ts";
import { enqueueFileCleanup } from "./cleanup.ts";
import { oldCachedQuery, uncacheMedia } from "./pruning_queries.ts";

/** How many media one job prunes. */
const mediaPerJob = 500;

const PruneJob = z.object({
    before: z.iso.datetime().transform((value) => new Date(value)),
    batch: z.int(),
});

/** Queues a batch of the pass over what was cached before `before`, the `batch`th. */
const enqueueBatch = (ctx: Context, before: Date, batch: number) =>
    mediaPruneQueue.enqueue(ctx, { before: before.toISOString(), batch }, {
        dedupeKey: `${mediaPruneQueue.name}:${before.toISOString()}:${batch}`,
    });

/** Queues a pass over the attachments cached more than `remote_media_days` ago. */
export const startMediaPruning = async (ctx: Context): Promise<void> => {
    await enqueueBatch(ctx, new Date(ctx.clock.now().getTime() - ctx.settings.remoteMediaMs), 0);
};

/** Starts {@link mediaPruneQueue}'s work each day. */
export const mediaPruneStartQueue = defineQueue({
    name: "remote-media-prune-start",
    every: "day",
    concurrency: 1,
    handler: (ctx) => startMediaPruning(ctx),
});

/**
 * Prunes the files of old cached remote attachments, a batch at a time: the next batch of a pass,
 * and queues the job for the batch after, if there may be one.
 */
export const mediaPruneQueue = defineQueue({
    name: "remote-media-prune",
    payload: PruneJob,
    concurrency: 1,
    handler: async (ctx, { before, batch }) => {
        await ctx.transaction(async (tx) => {
            const { found } = await pruneBatch(tx, before);
            if (found === mediaPerJob) {
                await enqueueBatch(tx, before, batch + 1);
            }
        });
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
        if (found < mediaPerJob) return total;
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
    const batch = await oldCachedQuery(ctx, before, mediaPerJob).execute();
    if (batch.length === 0) return { found: 0, cleared: 0 };

    const cleared = await uncacheMedia(ctx, batch.map((row) => row.id), before);
    await enqueueFileCleanup(ctx, batch.flatMap((row) => [row.sha256, row.preview_sha256]));

    return { found: batch.length, cleared };
};
