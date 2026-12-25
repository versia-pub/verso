/**
 * A draft's media as the media viewer takes them.
 * @module
 */
import type { ViewerItem } from "../../ui/media-viewer/slide.ts";
import type { Draft } from "./drafts.ts";
import { previewMedia } from "./attachments.ts";
import { showsPreview } from "./media-labels.ts";

/** The draft's pictures and where `id` is among them, or `undefined` when it isn't one of them. */
export const draftViewer = (
    media: Draft["media"],
    id: string,
): { items: ViewerItem[]; index: number } | undefined => {
    const pictures = media.filter(({ type, previewUrl }) => showsPreview(type, previewUrl));
    const index = pictures.findIndex((picture) => picture.id === id);
    if (index === -1) return undefined;

    const items = pictures.map((picture): ViewerItem => ({
        ...previewMedia(picture),
        // The viewer shows any other preview as a picture.
        type: picture.type === "gifv" ? "gifv" : "image",
    }));

    return { items, index };
};
