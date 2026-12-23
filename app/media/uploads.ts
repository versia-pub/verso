/**
 * Media uploaded by users, to attach to their statuses or as their avatars and headers, their
 * descriptions and thumbnails. Images, video and audio are processed by jobs, which store them
 * without metadata and generate previews. Anything else is stored as uploaded.
 * @module
 */
import { Unprocessable } from "../kernel/errors.ts";
import type { Context } from "../kernel/context.ts";
import { bytesSource } from "../kernel/files.ts";
import { type Fit, formatHeadLength, imageFormatOf, imageFormats } from "../kernel/images.ts";
import { startsPlayable } from "../kernel/playable.ts";
import { spool } from "../kernel/spool.ts";
import type { MediaRow } from "./media_queries.ts";
import { unattachedUploads } from "./attachment_queries.ts";
import { deleteFileIfUnused, enqueueFileCleanup, keepUsed } from "./cleanup.ts";
import { playableQueue } from "./playable_processing.ts";
import { mediaQueue } from "./processing.ts";
import {
    deleteMedia,
    findUpload,
    insertUpload,
    lockPreview,
    updateUpload,
} from "./upload_queries.ts";

/** A file being uploaded. */
export type NewUpload = {
    readonly file: Blob;
    /** The media type the client says the file has, like `application/zip`. */
    readonly mediaType: string;
    readonly description?: string;
    /** The point an image's thumbnails are cropped around, from -1 to 1 on each axis. */
    readonly focus?: { readonly x: number; readonly y: number };
    /** A picture to show video or audio as. */
    readonly thumbnail?: Blob;
};

/**
 * The video and audio types Verso serves and caches, which are those Mastodon accepts. Cached remote
 * files aren't inspected, but are never served as a page, because responses tell browsers not to
 * sniff types.
 * @see https://github.com/mastodon/mastodon/blob/v4.7.0/app/models/media_attachment.rb
 */
export const playableTypes: ReadonlySet<string> = new Set([
    "video/webm",
    "video/mp4",
    "video/quicktime",
    "video/ogg",
    "audio/wave",
    "audio/wav",
    "audio/x-wav",
    "audio/x-pn-wave",
    "audio/vnd.wave",
    "audio/ogg",
    "audio/vorbis",
    "audio/mpeg",
    "audio/mp3",
    "audio/webm",
    "audio/flac",
    "audio/aac",
    "audio/m4a",
    "audio/x-m4a",
    "audio/mp4",
    "audio/3gpp",
]);

/** Whether `mediaType` is a video or audio type Verso serves as such. */
export const isPlayable = (mediaType: string): boolean => playableTypes.has(mediaType);

/** Image types clients can be counted on to display. */
export const pictureTypes: ReadonlySet<string> = new Set([
    "image/png",
    "image/jpeg",
    "image/gif",
    "image/webp",
    "image/avif",
]);

/** Whether remote media of the type `mediaType` is cached: an image clients show, or playable. */
export const isCacheable = (mediaType: string): boolean =>
    pictureTypes.has(mediaType) || isPlayable(mediaType);

/**
 * The type a client declares for a file, without its parameters, if it is a well-formed media type.
 */
const claimedTypeOf = (mediaType: string) => {
    const [type = ""] = mediaType.split(";");
    const claimed = type.trim().toLowerCase();

    return /^[\w.+-]+\/[\w.+-]+$/.test(claimed) ? claimed : "application/octet-stream";
};

/** Whether `mediaType` says it is video or audio, whether or not Verso serves it as such. */
const isTimed = (mediaType: string) =>
    mediaType.startsWith("video/") || mediaType.startsWith("audio/");

/** The first bytes of `file`, which say whether it is an image, video or audio. */
const headOf = (file: Blob) => file.slice(0, formatHeadLength).bytes();

/**
 * Stores the preview of `thumbnail`, and returns it with the columns that make it a media's
 * preview. Nothing else of the picture is kept. Refuses one that isn't an image Verso can process.
 */
const storeThumbnail = async (ctx: Context, thumbnail: Blob) => {
    // Only its first frame, as Mastodon's thumbnails are still.
    const result = await ctx.images.process(thumbnail.stream(), undefined, true);
    if (!result.ok) throw new Unprocessable(`The thumbnail is ${result.reason}`);

    const { preview, thumbhash, blurhash } = result.image;
    const file = await bytesSource(preview.bytes);
    await ctx.files.put(file, preview.mediaType);

    const columns = {
        preview_sha256: file.sha256,
        preview_width: preview.width,
        preview_height: preview.height,
        thumbhash,
        blurhash,
    };

    return { file, mediaType: preview.mediaType, columns };
};

/**
 * Stores a file uploaded by `accountId`, which starts with `head`. An image is scaled down to fit in
 * `fit` if given, and kept as its first frame only if `still`.
 */
const store = async (
    ctx: Context,
    accountId: string,
    given: NewUpload,
    head: Uint8Array,
    fit?: Fit,
    still = false,
): Promise<MediaRow> => {
    const format = imageFormatOf(head);
    const claimed = claimedTypeOf(given.mediaType);
    const timed = isTimed(claimed);
    const playable = format === undefined && (timed || startsPlayable(head));
    // Video and audio may hold metadata, so their type keeps them a download until processed.
    const type = format === undefined ? "application/octet-stream" : imageFormats[format].mediaType;
    // What clients are told. A file that is kept as it is mustn't claim to be one they display.
    const mediaType = format !== undefined
        ? type
        : playable
        ? timed ? claimed : "video/mp4"
        : claimed.startsWith("image/")
        ? "application/octet-stream"
        : claimed;

    // Before anything is stored, as it may be refused.
    const thumbnail = playable && given.thumbnail
        ? await storeThumbnail(ctx, given.thumbnail)
        : undefined;

    await using file = await spool(given.file.stream());
    // Stored before the transaction, which mustn't wait on the file store; `keepUsed` ensures it is
    // still stored. A file already stored may be served, so its type isn't replaced.
    if (!await ctx.files.has(file.sha256)) await ctx.files.put(file, type);
    const now = ctx.clock.now();

    const row: MediaRow = {
        id: ctx.ids(),
        instance_id: null,
        url: null,
        media_type: mediaType,
        size: file.size,
        sha256: file.sha256,
        remote_sha256: null,
        cached_type: null,
        width: null,
        height: null,
        duration: null,
        thumbhash: null,
        description: given.description ?? null,
        created_at: now,
        account_id: accountId,
        upload_sha256: file.sha256,
        processed_at: format === undefined && !playable ? now : null,
        preview_sha256: null,
        preview_width: null,
        preview_height: null,
        blurhash: null,
        focus_x: given.focus?.x ?? null,
        focus_y: given.focus?.y ?? null,
        fit_width: fit?.width ?? null,
        fit_height: fit?.height ?? null,
        still,
        ...thumbnail?.columns,
    };

    await ctx.transaction(async (tx) => {
        await keepUsed(tx, file, type);
        if (thumbnail) await keepUsed(tx, thumbnail.file, thumbnail.mediaType);
        await insertUpload(tx, row);

        if (row.processed_at !== null) return;

        const queue = playable ? playableQueue : mediaQueue;
        await queue.enqueue(tx, { mediaId: row.id }, { maxAttempts: 3 });
    });

    return row;
};

/**
 * Stores a file uploaded by `accountId`. An image, video or audio file is processed by a job, and
 * its row says it is being processed until then; anything else is ready immediately. The file is
 * written to disk and hashed as it is read, so only what the request has buffered is held in memory.
 * Refuses a file larger than allowed.
 */
export const upload = async (
    ctx: Context,
    accountId: string,
    given: NewUpload,
): Promise<MediaRow> => {
    const head = await headOf(given.file);
    const { max_upload_bytes, max_file_bytes } = ctx.settings.media;
    const limit = imageFormatOf(head) ? max_upload_bytes : max_file_bytes;
    if (given.file.size > limit) throw new Unprocessable(`Must be at most ${limit} bytes`);

    return await store(ctx, accountId, given, head);
};

/**
 * Stores an image uploaded by `accountId`, like an avatar, to be scaled down to fit in `fit` when
 * it is processed, and to be kept as its first frame only if `still`. Otherwise it works like
 * {@link upload}, but leaves limiting its size to the caller. Returns `undefined`, storing nothing,
 * if it isn't an image.
 */
export const uploadPicture = async (
    ctx: Context,
    accountId: string,
    given: NewUpload,
    fit: Fit,
    still = false,
): Promise<MediaRow | undefined> => {
    const head = await headOf(given.file);

    return imageFormatOf(head) && await store(ctx, accountId, given, head, fit, still);
};

/** How an upload is described: its alt text, and the point its thumbnails are cropped around. */
export type UploadDescription = Pick<NewUpload, "description" | "focus">;

/**
 * Makes `thumbnail` the preview of the video or audio `row`, uploaded by `accountId`, along with
 * the changes to its `columns`. Refuses other media.
 */
const replaceThumbnail = async (
    ctx: Context,
    accountId: string,
    row: MediaRow,
    thumbnail: Blob,
    columns: Parameters<typeof updateUpload>[3],
) => {
    if (!isTimed(row.media_type)) {
        throw new Unprocessable("Only video and audio can have a thumbnail");
    }

    const preview = await storeThumbnail(ctx, thumbnail);
    await ctx.transaction(async (tx) => {
        await keepUsed(tx, preview.file, preview.mediaType);
        const before = await lockPreview(tx, row.id);
        await updateUpload(tx, row.id, accountId, { ...columns, ...preview.columns });

        // The upload may have been deleted in the meantime.
        await enqueueFileCleanup(tx, [before ? before.preview_sha256 : preview.file.sha256]);
    });
};

/**
 * Updates the description or thumbnail of the upload `id` if `accountId` uploaded it, and returns
 * it, or `undefined` if they didn't, or if a status has it and it is given a thumbnail. Fields that
 * are omitted stay unchanged; an empty description clears it.
 */
export const describeUpload = async (
    ctx: Context,
    accountId: string,
    id: string,
    changes: UploadDescription & Pick<NewUpload, "thumbnail">,
): Promise<MediaRow | undefined> => {
    const columns = {
        ...changes.description !== undefined && { description: changes.description || null },
        ...changes.focus && { focus_x: changes.focus.x, focus_y: changes.focus.y },
    };

    if (changes.thumbnail) {
        const [row] = await unattachedUploads(ctx, accountId, [id]);
        if (row === undefined || processingFailed(row)) return row;

        await replaceThumbnail(ctx, accountId, row, changes.thumbnail, columns);
    } else if (Object.keys(columns).length > 0) await updateUpload(ctx, id, accountId, columns);

    return await findUpload(ctx, id, accountId);
};

/**
 * Deletes the uploads of `ids` by `accountId` that no status uses nor has reserved, along with the
 * files nothing else uses, and returns their ids.
 */
export const deleteUploads = async (
    ctx: Context,
    accountId: string,
    ids: readonly string[],
): Promise<string[]> => {
    const removed = await ctx.transaction(async (tx) =>
        await deleteMedia(tx, (await unattachedUploads(tx, accountId, ids)).map((row) => row.id))
    );

    const keys = new Set(
        removed.flatMap((row) => [row.sha256, row.preview_sha256, row.upload_sha256]),
    );
    for (const key of keys) if (key !== null) await deleteFileIfUnused(ctx, key);

    return removed.map((row) => row.id);
};

/**
 * Whether an upload couldn't be processed, so it is neither served nor attached.
 * Every other upload has a SHA-256.
 */
export const processingFailed = (upload: MediaRow): boolean => upload.sha256 === null;
