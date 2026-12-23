import { MediaAttachment, MediaCreate, MediaUpdate } from "@versia/client-api";
import { z } from "zod";
import { NotFound, Unprocessable } from "../kernel/errors.ts";
import { byteRangeOf } from "../http/range.ts";
import { defineRoute, type Route } from "../http/route.ts";
import { Binary, Redirect } from "../http/responses.ts";
import type { Limits, MediaLimits } from "../config/config_sections.ts";
import type { Context } from "../kernel/context.ts";
import type { MediaRow } from "./media_queries.ts";
import { renderAttachment } from "./render.ts";
import { serveFile } from "./serving.ts";
import { findUpload } from "./upload_queries.ts";
import { deleteUploads, describeUpload, processingFailed, upload } from "./uploads.ts";

/** Room for the form's other fields and boundaries, besides the files. */
const formBytes = 64 * 1024;

const MediaId = z.object({ id: z.string() });

/**
 * The upload response, with Mastodon's codes: 200 once processed, 206 while processing, and 422 for
 * one that couldn't be processed.
 */
const progressOf = (ctx: Context, row: MediaRow) => {
    if (processingFailed(row)) {
        throw new Unprocessable("Error processing thumbnail for uploaded media");
    }

    return row.processed_at === null
        ? { status: 206 as const, body: renderAttachment(ctx, row) }
        : { status: 200 as const, body: renderAttachment(ctx, row) };
};

/**
 * Routes for uploading media, limited by `media`, and for updating its description, limited by
 * `limits`.
 */
export const mediaRoutes = (media: MediaLimits, limits: Limits): readonly Route[] => [
    defineRoute({
        method: "POST",
        path: "/api/v2/media",
        summary: "Upload media as an attachment (async)",
        description: "Creates a media attachment to be used with a new status. The full sized " +
            "media will be processed asynchronously in the background for large uploads.",
        docs: "https://docs.joinmastodon.org/methods/media/#v2",
        tags: ["media"],
        auth: { require: "user", scope: "write:media", permission: "owner:media" },
        // The file and its thumbnail.
        maxBodyBytes: Math.max(media.max_upload_bytes, media.max_file_bytes) +
            media.max_upload_bytes + formBytes,
        body: MediaCreate(media, limits),
        responses: { 200: MediaAttachment, 202: MediaAttachment },
        handler: async (ctx, { body, viewer }) => {
            const row = await upload(ctx, viewer.accountId, {
                file: body.file,
                mediaType: body.file.type,
                thumbnail: body.thumbnail,
                description: body.description || undefined,
                focus: body.focus,
            });

            const reply = renderAttachment(ctx, row);

            return row.processed_at === null
                ? { status: 202, body: reply }
                : { status: 200, body: reply };
        },
    }),
    defineRoute({
        method: "GET",
        path: "/api/v1/media/:id",
        summary: "Get media attachment",
        description: "Get a media attachment, before it is attached to a status and posted, but " +
            "after it is accepted for processing. Use this method to check that the full-sized " +
            "media has finished processing.",
        docs: "https://docs.joinmastodon.org/methods/media/#get",
        tags: ["media"],
        auth: { require: "user", scope: "write:media", permission: "owner:media" },
        params: MediaId,
        responses: { 200: MediaAttachment, 206: MediaAttachment },
        handler: async (ctx, { params, viewer }) => {
            const row = await findUpload(ctx, params.id, viewer.accountId);
            if (row === undefined) throw new NotFound();

            return progressOf(ctx, row);
        },
    }),
    defineRoute({
        method: "PUT",
        path: "/api/v1/media/:id",
        summary: "Update media attachment",
        description: "Update a MediaAttachment's parameters, before it is attached to a status " +
            "and posted.",
        docs: "https://docs.joinmastodon.org/methods/media/#update",
        tags: ["media"],
        auth: { require: "user", scope: "write:media", permission: "owner:media" },
        params: MediaId,
        maxBodyBytes: media.max_upload_bytes + formBytes,
        body: MediaUpdate(media, limits),
        responses: { 200: MediaAttachment, 206: MediaAttachment },
        handler: async (ctx, { params, body, viewer }) => {
            const row = await describeUpload(ctx, viewer.accountId, params.id, body);
            if (row === undefined) throw new NotFound();

            return progressOf(ctx, row);
        },
    }),
    defineRoute({
        method: "DELETE",
        path: "/api/v1/media/:id",
        summary: "Delete media attachment",
        description: "Delete a media attachment that is not currently attached to a status.",
        docs: "https://docs.joinmastodon.org/methods/media/#delete",
        tags: ["media"],
        auth: { require: "user", scope: "write:media", permission: "owner:media" },
        params: MediaId,
        responses: { 200: z.object({}) },
        handler: async (ctx, { params, viewer }) => {
            const row = await findUpload(ctx, params.id, viewer.accountId);
            // Avatars and headers aren't attachments.
            if (row === undefined || row.fit_width !== null) throw new NotFound();

            if ((await deleteUploads(ctx, viewer.accountId, [row.id])).length === 0) {
                throw new Unprocessable("Media attachment is currently used by a status");
            }

            return { status: 200, body: {} };
        },
    }),
    defineRoute({
        method: "GET",
        path: "/media/:key",
        summary: "Get uploaded file",
        description: "Files are kept under the SHA-256 of their bytes, so they never change. " +
            "A `Range` of one part of a file gets that part.",
        tags: ["media"],
        immutable: true,
        // Pages load many at once, so these requests are counted in their own bucket, which allows
        // ten times as many.
        rateLimit: { bucket: "media", times: 10 },
        params: z.object({ key: z.string() }),
        headers: z.object({ range: z.string().optional(), "if-range": z.string().optional() }),
        responses: {
            200: Binary("application/octet-stream"),
            206: Binary("application/octet-stream"),
            302: Redirect,
            416: z.object({ error: z.string() }),
        },
        handler: async (ctx, { params, headers }) => {
            // Files are named by their hash, so the key is a strong validator.
            const etag = `"${params.key}"`;
            const current = (headers["if-range"] ?? etag) === etag;
            const range = current ? byteRangeOf(headers.range ?? "") : undefined;

            const file = await serveFile(ctx, params.key, range);
            if (file === undefined) throw new NotFound();
            if ("location" in file) return { status: 302, location: file.location };
            if ("unsatisfiable" in file) {
                return {
                    status: 416,
                    body: { error: "Range not satisfiable" },
                    headers: { "content-range": `bytes */${file.unsatisfiable}` },
                };
            }

            const { stream, size, start, end } = file.part;
            return {
                status: range === undefined ? 200 : 206,
                file: stream,
                type: file.mediaType,
                ...file.download && { download: true as const },
                headers: {
                    "accept-ranges": "bytes",
                    "content-length": String(end - start + 1),
                    etag,
                    ...range && { "content-range": `bytes ${start}-${end}/${size}` },
                },
            };
        },
    }),
];
