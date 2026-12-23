/**
 * What the jobs that process uploads share: finishing an upload, and failing.
 * @module
 */
import { getLogger } from "@logtape/logtape";
import { z } from "zod";
import type { JobsTable } from "../jobs/tables.ts";
import type { Context } from "../kernel/context.ts";
import { emit } from "../kernel/events.ts";
import { deleteFileIfUnused } from "./cleanup.ts";
import type { MediaProcessed } from "./events.ts";
import { findMedia, type MediaRow } from "./media_queries.ts";
import { finishUpload, type Processed } from "./upload_queries.ts";

const logger = getLogger(["verso", "media"]);

/** What a job that processes an upload is given. */
export const MediaJob = z.object({ mediaId: z.string() });

/**
 * Marks the upload `id` as processed with the result `processed`, unless it already is, and tells
 * the rest of Verso. Returns whether it changed.
 */
export const finishProcessing = async (
    tx: Context,
    id: string,
    processed: Processed,
): Promise<boolean> => {
    if (!await finishUpload(tx, id, processed)) return false;

    const event: MediaProcessed = {
        type: "media.processed",
        mediaId: id,
        stored: processed.sha256 !== null,
    };
    await emit(tx, event);

    return true;
};

/**
 * Marks the upload `id` as failed and removes its original, `uploaded`. Nothing of it is stored,
 * because it may hold metadata.
 */
export const failProcessing = async (ctx: Context, id: string, uploaded: string): Promise<void> => {
    await ctx.transaction((tx) =>
        finishProcessing(tx, id, { sha256: null, size: null, width: null, height: null })
    );
    await deleteFileIfUnused(ctx, uploaded);
};

/** Runs `process` for the upload in a job, which is marked failed if the last attempt throws. */
export const processingUpload = (
    process: (ctx: Context, row: MediaRow, uploaded: string) => Promise<void>,
): (ctx: Context, payload: z.infer<typeof MediaJob>, job: JobsTable) => Promise<void> =>
async (ctx, { mediaId }, job) => {
    const row = await findMedia(ctx, mediaId);
    if (row === undefined || row.upload_sha256 === null) return;

    try {
        await process(ctx, row, row.upload_sha256);
    } catch (error) {
        if (job.attempts < job.max_attempts) throw error;

        logger.warn("Couldn't process {id}, so it is removed: {error}", { id: mediaId, error });
        await failProcessing(ctx, mediaId, row.upload_sha256);
    }
};
