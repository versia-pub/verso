/**
 * Storing processed images: putting their files in the file store, and giving the columns of the
 * media that uses them.
 * @module
 */
import type { Context } from "../kernel/context.ts";
import { bytesSource, type FileSource } from "../kernel/files.ts";
import type { Picture, ProcessedImage } from "../kernel/images.ts";
import { keepUsed } from "./cleanup.ts";
import type { MediaRow } from "./media_queries.ts";
import type { PreviewColumns } from "./upload_queries.ts";

/** A file in the file store, and the type it is stored as. */
type StoredFile = { readonly file: FileSource; readonly mediaType: string };

/** Files that were stored, and the columns to set on the media that uses them. */
export type Stored<Columns> = {
    readonly files: readonly StoredFile[];
    readonly columns: Columns;
};

type ImageColumns = PreviewColumns & Pick<MediaRow, "sha256" | "size" | "width" | "height">;

const storePicture = async (ctx: Context, picture: Picture): Promise<StoredFile> => {
    const file = await bytesSource(picture.bytes);
    await ctx.files.put(file, picture.mediaType);

    return { file, mediaType: picture.mediaType };
};

/** Stores only the preview of `image`, and returns its file and the columns it sets. */
export const storePreview = async (
    ctx: Context,
    image: ProcessedImage,
): Promise<Stored<PreviewColumns>> => {
    const { preview, thumbhash, blurhash } = image;
    const stored = await storePicture(ctx, preview);

    return {
        files: [stored],
        columns: {
            thumbhash,
            blurhash,
            preview_sha256: stored.file.sha256,
            preview_width: preview.width,
            preview_height: preview.height,
        },
    };
};

/**
 * Stores `image` and its preview, and returns their files and the columns they set, except for the
 * image's type, whose column depends on where the media is from.
 */
export const storeImage = async (
    ctx: Context,
    image: ProcessedImage,
): Promise<Stored<ImageColumns>> => {
    const stored = await storePicture(ctx, image);
    const preview = await storePreview(ctx, image);

    return {
        files: [stored, ...preview.files],
        columns: {
            sha256: stored.file.sha256,
            size: image.bytes.length,
            width: image.width,
            height: image.height,
            ...preview.columns,
        },
    };
};

/** Ensures that `files` are still stored, like {@link keepUsed}. */
export const keepAllUsed = async (tx: Context, files: readonly StoredFile[]): Promise<void> => {
    for (const { file, mediaType } of files) await keepUsed(tx, file, mediaType);
};
