/**
 * Reads the instance's icon and picture as Verso starts, so a wrong file stops it then.
 * @module
 */
import {
    formatHeadLength,
    imageFormatOf,
    imageFormats,
    type Picture,
    pngSize,
} from "../kernel/images.ts";
import { problemsText, type Sources } from "./interpolate.ts";

type Thumbnail = Pick<Picture, "bytes" | "mediaType">;

/** The configured pictures, as read from their files. */
export type Pictures = {
    readonly icon?: Picture;
    readonly thumbnail?: Thumbnail;
};

type Bytes = Picture["bytes"];

const loadIcon = (bytes: Bytes, path: string): Picture | string => {
    const size = pngSize(bytes);
    if (size === undefined) return `${path} isn't a PNG`;

    return size.width === size.height
        ? { bytes, mediaType: imageFormats.png.mediaType, ...size }
        : `The icon must be square, but ${path} is ${size.width}x${size.height}`;
};

const loadThumbnail = (bytes: Bytes, path: string): Thumbnail | string => {
    const format = imageFormatOf(bytes.subarray(0, formatHeadLength));

    // Not every browser shows HEIC.
    return format === undefined || format === "heic"
        ? `${path} isn't a PNG, JPEG, WebP, GIF or AVIF image`
        : { bytes, mediaType: imageFormats[format].mediaType };
};

/** The pictures at the configured paths, or what is wrong with their files. */
export const loadPictures = async (
    paths: { readonly icon?: string; readonly thumbnail?: string },
    sources: Sources,
): Promise<{ ok: true; pictures: Pictures } | { ok: false; error: string }> => {
    const problems: { path: string[]; message: string }[] = [];
    const load = async <T extends object>(
        key: keyof Pictures,
        check: (bytes: Bytes, path: string) => T | string,
    ): Promise<T | undefined> => {
        const path = paths[key];
        if (path === undefined) return undefined;

        let picture: T | string;
        try {
            picture = check(await sources.readBytes(path), path);
        } catch (error) {
            picture = `Can't read ${path}: ${String(error)}`;
        }
        if (typeof picture !== "string") return picture;

        problems.push({ path: ["instance", key], message: picture });
        return undefined;
    };

    const icon = await load("icon", loadIcon);
    const thumbnail = await load("thumbnail", loadThumbnail);

    return problems.length === 0
        ? { ok: true, pictures: { ...icon && { icon }, ...thumbnail && { thumbnail } } }
        : { ok: false, error: problemsText(problems) };
};
