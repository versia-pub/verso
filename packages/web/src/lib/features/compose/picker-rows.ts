/**
 * The rows the emoji picker's virtual list shows.
 * @module
 */
import { type EmojiSection, type PickerEmoji, rowsOf } from "./emoji-catalog.ts";

/** A section's title or a row of its emoji. */
export type PickerItem =
    | { readonly kind: "heading"; readonly id: string; readonly label: string }
    | {
        readonly kind: "row";
        readonly key: string;
        readonly sectionId: string;
        readonly emoji: readonly PickerEmoji[];
    };

/** The list's items, and where each section's heading is among them. */
export type PickerRows = {
    readonly items: readonly PickerItem[];
    /** The index of each section's heading, by the section's id. */
    readonly headings: ReadonlyMap<string, number>;
};

const rowItems = (sectionId: string, emoji: readonly PickerEmoji[], columns: number) =>
    rowsOf(emoji, columns).map((row, index): PickerItem => ({
        kind: "row",
        key: `${sectionId}:${index}`,
        sectionId,
        emoji: row,
    }));

/** `sections` as a heading and rows of `columns` each, leaving out the sections with no emoji. */
export const pickerRows = (sections: readonly EmojiSection[], columns: number): PickerRows => {
    const items: PickerItem[] = [];
    const headings = new Map<string, number>();

    for (const { id, label, emoji } of sections) {
        if (emoji.length === 0) continue;

        headings.set(id, items.length);
        items.push({ kind: "heading", id, label }, ...rowItems(id, emoji, columns));
    }

    return { items, headings };
};

/** Search results in rows of `columns`, with no headings. */
export const searchRows = (emoji: readonly PickerEmoji[], columns: number): PickerRows => ({
    items: rowItems("search", emoji, columns),
    headings: new Map(),
});
