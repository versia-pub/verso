/**
 * Processing uploaded video and audio: storing it without metadata, in a format browsers play, with
 * a preview from a frame or the cover art unless it has a thumbnail. A file that is neither becomes
 * an ordinary one.
 * @module
 */
import { getLogger } from "@logtape/logtape";
import { defineQueue } from "../jobs/define_queue.ts";
import { PermanentFailure } from "../jobs/worker.ts";
import type { Context } from "../kernel/context.ts";
import { bytesSource } from "../kernel/files.ts";
import type { ProcessedImage } from "../kernel/images.ts";
import { deleteFileIfUnused, enqueueFileCleanup, keepUsed } from "./cleanup.ts";
import { failProcessing, finishProcessing, MediaJob, processingUpload } from "./finishing.ts";
import type { MediaRow } from "./media_queries.ts";
import { addPreview } from "./upload_queries.ts";

const logger = getLogger(["verso", "media"]);

/** What vips makes of the still of the media `id`, or `undefined` if it can't. */
export const imageOfStill = async (
    ctx: Context,
    id: string,
    still: Uint8Array<ArrayBuffer>,
): Promise<ProcessedImage | undefined> => {
    try {
        const result = await ctx.images.process(ReadableStream.from([still]));
        if (result.ok) return result.image;

        logger.warn("No preview for {id}, as its still is {reason}", { id, reason: result.reason });
    } catch (error) {
        logger.warn("Couldn't make a preview for {id}: {error}", { id, error });
    }

    return undefined;
};

/**
 * Processes the video or audio `row`, then removes the original upload, `uploaded`. A file that
 * turns out to be neither is kept as it is, as a download. One that is broken or too large is marked
 * failed and removed.
 */
const processPlayableUpload = async (ctx: Context, row: MediaRow, uploaded: string) => {
    // A run that stopped after processing it may have left the original.
    if (row.processed_at !== null) return await deleteFileIfUnused(ctx, uploaded);

    const stream = await ctx.files.get(uploaded);
    if (stream === undefined) throw new PermanentFailure(`The upload ${row.id} is gone`);

    const result = await ctx.playable.process(stream);
    if (!result.ok) {
        if (result.reason === "unsupported") {
            const kept = { sha256: uploaded, media_type: "application/octet-stream" };
            await ctx.transaction((tx) => finishProcessing(tx, row.id, kept));
            return;
        }

        logger.info("Removed {id}, as it is {reason}", { id: row.id, reason: result.reason });

        return await failProcessing(ctx, row.id, uploaded);
    }

    await using playable = result.playable;
    const image = playable.still && await imageOfStill(ctx, row.id, playable.still);
    const preview = image && {
        ...image.preview,
        thumbhash: image.thumbhash,
        blurhash: image.blurhash,
        file: await bytesSource(image.preview.bytes),
    };

    const files = [playable, ...preview ? [preview] : []];
    for (const { file, mediaType } of files) await ctx.files.put(file, mediaType);

    await ctx.transaction(async (tx) => {
        for (const { file, mediaType } of files) await keepUsed(tx, file, mediaType);

        const finished = await finishProcessing(tx, row.id, {
            sha256: playable.file.sha256,
            size: playable.file.size,
            media_type: playable.mediaType,
            width: playable.width,
            height: playable.height,
            duration: playable.duration,
        });
        // The upload was deleted, or another run got there first.
        if (!finished) return await enqueueFileCleanup(tx, files.map(({ file }) => file.sha256));

        // A thumbnail stays, even one given while this ran. The update above locked the row.
        const unusedPreview = preview && !await addPreview(tx, row.id, {
            preview_sha256: preview.file.sha256,
            preview_width: preview.width,
            preview_height: preview.height,
            thumbhash: preview.thumbhash,
            blurhash: preview.blurhash,
        });

        // The original has the metadata.
        await enqueueFileCleanup(tx, [uploaded, unusedPreview ? preview.file.sha256 : null]);
    });
};

/** The queue that processes uploaded video and audio, apart from images so that none wait on it. */
export const playableQueue = defineQueue({
    name: "media-playable",
    payload: MediaJob,
    concurrency: 1,
    // ffmpeg may spend half an hour copying a file and another converting it, before it is stored.
    leaseMs: 90 * 60_000,
    handler: processingUpload(processPlayableUpload),
});
