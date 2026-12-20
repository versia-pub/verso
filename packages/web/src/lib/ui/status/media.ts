/**
 * How a status's media is laid out and when it is covered.
 * @module
 */
import type { MediaAttachment } from "../../api/mod.ts";

/** The most media a status shows. */
const MAX_SHOWN = 4;

/** The grid of media: by how many there are, or one column if some have no picture. */
export type MediaLayout = "1" | "2" | "3" | "4" | "flow";

/** The kinds of media that have a picture to fill a cell with. */
export const hasPicture = (type: MediaAttachment["type"]): boolean =>
    type === "image" || type === "gifv" || type === "video";

/** The media shown, the layout it is in, and how many more there are than are shown. */
export const mediaLayout = (
    items: readonly MediaAttachment[],
): { shown: MediaAttachment[]; layout: MediaLayout; more: number } => {
    const shown = items.slice(0, MAX_SHOWN);
    const layout = shown.every(({ type }) => hasPicture(type))
        ? String(Math.max(shown.length, 1)) as MediaLayout
        : "flow";

    return { shown, layout, more: items.length - shown.length };
};

/** The media the viewer holds: images and gifs, in order. */
export const viewerItems = (items: readonly MediaAttachment[]): MediaAttachment[] =>
    items.filter(({ type }) => type === "image" || type === "gifv");

/** Where `item` is in the viewer, or `undefined` when it isn't shown there. */
export const viewerIndex = (
    items: readonly MediaAttachment[],
    item: MediaAttachment,
): number | undefined => {
    const index = viewerItems(items).findIndex(({ id }) => id === item.id);

    return index === -1 ? undefined : index;
};

/** Where in the viewer the "+N" tile opens: the first image or gif past the shown ones, if any. */
export const moreStart = (items: readonly MediaAttachment[]): number | undefined =>
    viewerItems(items.slice(MAX_SHOWN - 1)).length > 0
        ? viewerItems(items.slice(0, MAX_SHOWN - 1)).length
        : undefined;

/** Whether media is blurred until shown. A content warning covers it already. */
export const mediaHidden = (sensitive: boolean, spoilerText: string): boolean =>
    sensitive && spoilerText === "";
