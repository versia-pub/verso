/**
 * Processing uploaded images: storing them upright, without metadata and no larger than allowed,
 * with a preview, or reusing what processing another upload of the same file stored. An image that
 * can't be processed is stored as nothing, because it may hold metadata.
 * @module
 */
import { getLogger } from "@logtape/logtape";
import { lockKey } from "../db/locking.ts";
import { defineQueue } from "../jobs/define_queue.ts";
import { PermanentFailure } from "../jobs/worker.ts";
import type { Context } from "../kernel/context.ts";
import { bytesSource } from "../kernel/files.ts";
import type { Fit } from "../kernel/images.ts";
import { deleteFileIfUnused, keepUsed } from "./cleanup.ts";
import { failProcessing, finishProcessing, MediaJob, processingUpload } from "./finishing.ts";
import type { MediaRow } from "./media_queries.ts";
import { type Processed, processedUpload } from "./upload_queries.ts";

const logger = getLogger(["verso", "media"]);

/** The box the upload `row` is scaled down to fit in, if it has one. */
const fitOf = (row: MediaRow): Fit | undefined =>
    row.fit_width === null || row.fit_height === null
        ? undefined
        : { width: row.fit_width, height: row.fit_height };

/** What processing found, taken from another upload of the same file. */
const processedFrom = (row: MediaRow): Processed => ({
    sha256: row.sha256,
    size: row.size,
    media_type: row.media_type,
    width: row.width,
    height: row.height,
    thumbhash: row.thumbhash,
    blurhash: row.blurhash,
    preview_sha256: row.preview_sha256,
    preview_width: row.preview_width,
    preview_height: row.preview_height,
});

/**
 * Marks the upload `id` as processed using another upload of the same file, `uploaded`, if one was
 * scaled down to fit the same box `fit` and as still as `still`, and returns whether there was one.
 * Its files are locked and checked to still be stored first, so that if they were removed in the
 * meantime, this upload is processed again rather than left pointing at nothing.
 */
const reuseProcessed = async (
    ctx: Context,
    id: string,
    uploaded: string,
    fit: Fit | undefined,
    still: boolean,
) => {
    const before = await processedUpload(ctx, uploaded, fit, still);
    if (before === undefined) return false;

    return await ctx.transaction(async (tx) => {
        for (const key of [before.sha256, before.preview_sha256]) {
            if (key === null) continue;

            await lockKey(tx.db, key);
            if (!await tx.files.has(key)) return false;
        }

        await finishProcessing(tx, id, processedFrom(before));

        return true;
    });
};

/**
 * Processes the image `row`: stores it upright, without metadata and no larger than allowed or than
 * its box, with a preview, then removes the original upload, `uploaded`. An image that vips rejects
 * is marked failed and removed, because it may hold metadata. An upload that was already processed
 * once keeps that result.
 */
const processUpload = async (ctx: Context, row: MediaRow, uploaded: string) => {
    const fit = fitOf(row);

    // The other upload of the same file may also have removed the original, or left it for this
    // one. An upload that was already processed also gets here, because a run that stopped after
    // processing it may have left the original.
    if (await reuseProcessed(ctx, row.id, uploaded, fit, row.still)) {
        return await deleteFileIfUnused(ctx, uploaded);
    }

    const stream = await ctx.files.get(uploaded);
    if (stream === undefined) throw new PermanentFailure(`The upload ${row.id} is gone`);

    const result = await ctx.images.process(stream, fit, row.still);
    if (!result.ok) {
        logger.info("Removed {id}, as it is {reason}", { id: row.id, reason: result.reason });

        return await failProcessing(ctx, row.id, uploaded);
    }

    const { image } = result;
    const kept = await bytesSource(image.bytes);
    const preview = await bytesSource(image.preview.bytes);
    await ctx.files.put(kept, image.mediaType);
    await ctx.files.put(preview, image.preview.mediaType);

    const finished = await ctx.transaction(async (tx) => {
        await keepUsed(tx, kept, image.mediaType);
        await keepUsed(tx, preview, image.preview.mediaType);

        return await finishProcessing(tx, row.id, {
            sha256: kept.sha256,
            size: image.bytes.length,
            media_type: image.mediaType,
            width: image.width,
            height: image.height,
            thumbhash: image.thumbhash,
            blurhash: image.blurhash,
            preview_sha256: preview.sha256,
            preview_width: image.preview.width,
            preview_height: image.preview.height,
        });
    });

    // The original upload has its metadata, so it is removed. If another run got there first, what
    // this run stored may be unused.
    const unused = finished ? [uploaded] : [kept.sha256, preview.sha256];
    for (const key of unused) await deleteFileIfUnused(ctx, key);
};

/** The queue that processes uploaded images. */
export const mediaQueue = defineQueue({
    name: "media",
    payload: MediaJob,
    // Each job runs vips a few times, a minute each at most, and uses memory while it does.
    concurrency: 2,
    leaseMs: 15 * 60_000,
    handler: processingUpload(processUpload),
});
