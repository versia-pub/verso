/**
 * Media stored by Verso, as served. Processed images, video and audio are served as what they are,
 * and cached remote media as the type it was cached as. Any other file is served as a download, so
 * an uploaded page or script never runs as one.
 * @module
 */
import type { Context } from "../kernel/context.ts";
import type { ByteRange, StoredPart } from "../kernel/files.ts";
import { imageFormats } from "../kernel/images.ts";
import { findServedFile, type ServedRow } from "./upload_queries.ts";
import { isPlayable } from "./uploads.ts";

/**
 * A stored file or part of it, with the type it is served as, the location where the file store
 * serves it, or the size of a file that the range asked for is outside of.
 */
export type ServedFile = { readonly location: string } | { readonly unsatisfiable: number } | {
    readonly part: StoredPart;
    readonly mediaType: string;
    /** Whether browsers should download it rather than display it. */
    readonly download: boolean;
};

/**
 * The file stored under `key`, or the part of it `range` asks for, if processed or cached media is
 * stored as it, or has it as its preview. The original upload of an image, video or audio file is
 * never served because it may hold metadata. It is only stored until processing finishes.
 */
export const serveFile = async (
    ctx: Context,
    key: string,
    range?: ByteRange,
): Promise<ServedFile | undefined> => {
    const row = await findServedFile(ctx, key);
    if (row === undefined) return undefined;

    const location = ctx.files.publicUrl?.(key);
    if (location !== undefined) return { location };

    const part = await ctx.files.read(key, range);
    if (part === undefined || "unsatisfiable" in part) return part;

    // Previews are always WebP.
    if (row.preview_sha256 === key) {
        return { part, mediaType: imageFormats.webp.mediaType, download: false };
    }

    const mediaType = servedTypeOf(row);

    return { part, mediaType, download: mediaType === "application/octet-stream" };
};

/**
 * The type a processed or cached file is served as. A local file is served as its own type if it is
 * an image Verso processed, which has a preview, or is playable, and a remote one as the type it was
 * cached as; otherwise as `application/octet-stream`, so browsers download it.
 */
export const servedTypeOf = (row: ServedRow): string => {
    if (row.instance_id !== null) return row.cached_type ?? "application/octet-stream";

    const shown = row.media_type.startsWith("image/")
        ? row.preview_sha256 !== null
        : isPlayable(row.media_type);

    return shown ? row.media_type : "application/octet-stream";
};
