/**
 * Where a key moves to, and how big a slide is.
 * @module
 */
import type { MediaAttachment } from "../../api/mod.ts";

/** What the viewer reads of an attachment, which a draft's media can give too. */
export type ViewerItem = Pick<
    MediaAttachment,
    "id" | "type" | "url" | "remote_url" | "preview_url" | "description" | "meta"
>;

/**
 * The slide a key moves to from `current`, or `undefined` when the key moves nowhere. The arrows
 * follow the reading direction, so they swap in a right-to-left page.
 */
export const slideForKey = (
    key: string,
    current: number,
    count: number,
    rtl: boolean,
): number | undefined => {
    const last = count - 1;
    const next = rtl ? "ArrowLeft" : "ArrowRight";
    const previous = rtl ? "ArrowRight" : "ArrowLeft";

    if (key === next) return Math.min(current + 1, last);
    if (key === previous) return Math.max(current - 1, 0);
    if (key === "Home") return 0;
    if (key === "End") return last;

    return undefined;
};

/** The width over the height of an attachment's picture, or `undefined` when it isn't known. */
export const ratioOf = ({ meta }: Pick<MediaAttachment, "meta">): number | undefined => {
    const { width, height, aspect } = meta?.original ?? {};
    if (width !== undefined && height !== undefined && width > 0 && height > 0) {
        return width / height;
    }

    return aspect !== undefined && aspect > 0 ? aspect : undefined;
};

/** The width over the height of a loaded picture or video, or `undefined` before it has a size. */
export const loadedRatio = (media: HTMLImageElement | HTMLVideoElement): number | undefined => {
    const [width, height] = "naturalWidth" in media
        ? [media.naturalWidth, media.naturalHeight]
        : [media.videoWidth, media.videoHeight];

    return width > 0 && height > 0 ? width / height : undefined;
};

/** The file of an attachment, or `undefined` when it has none. */
export const fileOf = (
    attachment: Pick<MediaAttachment, "url" | "remote_url">,
): string | undefined => attachment.url ?? attachment.remote_url ?? undefined;
