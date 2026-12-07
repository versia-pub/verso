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

/** Whether media is blurred until shown. A content warning covers it already. */
export const mediaHidden = (sensitive: boolean, spoilerText: string): boolean =>
    sensitive && spoilerText === "";
