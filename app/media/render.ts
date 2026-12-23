import type { MediaAttachment } from "@versia/client-api";
import type { Context } from "../kernel/context.ts";
import type { MediaRow } from "./media_queries.ts";
import { servedTypeOf } from "./serving.ts";
import { isCacheable } from "./uploads.ts";

/**
 * Where the local file stored under `key` is served: by the file store if it serves files,
 * otherwise by Verso.
 */
export const fileUrl = (ctx: Context, key: string): string =>
    ctx.files.publicUrl?.(key) ?? ctx.urls.url`/media/${key}`;

/** A size as Mastodon renders it, if known. */
const dimensions = (width: number | null, height: number | null) =>
    width === null || height === null || width === 0 || height === 0
        ? undefined
        : { width, height, size: `${width}x${height}`, aspect: width / height };

/**
 * The kind of media that Mastodon clients are told. A processed local file is the kind it is served
 * as, so one only offered as a download is generic.
 */
const typeOf = (row: MediaRow): MediaAttachment["type"] => {
    const processed = row.instance_id === null && row.processed_at !== null;
    const [kind] = (processed ? servedTypeOf(row) : row.media_type).split("/");

    return kind === "image" || kind === "video" || kind === "audio" ? kind : "unknown";
};

/** How long `row`'s video or audio is, and its bits per second, as far as known. */
const playbackOf = ({ size, duration }: MediaRow) =>
    duration === null ? undefined : {
        duration,
        ...size !== null && duration > 0 && { bitrate: Math.round(size * 8 / duration) },
    };

/** Whether `row` is remote media not cached yet, which the media proxy caches when asked for. */
export const proxied = (ctx: Context, row: MediaRow): boolean =>
    // Only remote media has a URL.
    row.url !== null && row.processed_at === null && ctx.settings.cacheRemoteMedia &&
    isCacheable(row.media_type);

/** Where the media proxy serves the media `id`, or its preview if `small`. */
export const proxyUrl = (ctx: Context, id: string, small = false): string =>
    small ? ctx.urls.url`/media/proxy/${id}/small` : ctx.urls.url`/media/proxy/${id}`;

/**
 * Where the media `row` is served: at the media proxy's URL if it will be cached, else Verso's once
 * processed or cached, else the remote instance's. Local media that isn't processed has none yet,
 * and neither has local media that couldn't be processed.
 */
export const mediaUrl = (ctx: Context, row: MediaRow): string | null =>
    proxied(ctx, row)
        ? proxyUrl(ctx, row.id)
        : row.processed_at !== null && row.sha256 !== null
        ? fileUrl(ctx, row.sha256)
        : row.url;

/**
 * Media as Mastodon's API renders it. Local media is served at Verso's URL once processed, and
 * remote media once cached; until then, remote media that will be cached is at the media proxy's
 * URL, and other remote media at the remote instance's URL.
 * @see https://docs.joinmastodon.org/entities/MediaAttachment/
 */
export const renderAttachment = (ctx: Context, row: MediaRow): MediaAttachment => {
    const type = typeOf(row);
    const size = dimensions(row.width, row.height);
    const playback = type === "video" || type === "audio" ? playbackOf(row) : undefined;
    const original = (size || playback) && { ...size, ...playback };
    const small = dimensions(row.preview_width, row.preview_height);
    const focus = row.focus_x === null || row.focus_y === null
        ? undefined
        : { x: row.focus_x, y: row.focus_y };

    return {
        id: row.id,
        type,
        // Local media has no URL of its own, so it has none until processed.
        url: mediaUrl(ctx, row),
        preview_url: proxied(ctx, row)
            // Audio may have no cover art, so it has no preview until cached.
            ? row.media_type.startsWith("audio/") ? null : proxyUrl(ctx, row.id, true)
            : row.preview_sha256
            ? fileUrl(ctx, row.preview_sha256)
            : null,
        // Local media has no remote URL.
        remote_url: row.url,
        meta: original || small || focus
            ? {
                ...original && { original },
                ...small && { small },
                ...focus && { focus },
            }
            : null,
        description: row.description,
        blurhash: row.blurhash,
    };
};
