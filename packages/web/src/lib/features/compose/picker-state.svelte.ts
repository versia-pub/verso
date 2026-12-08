/**
 * What the emoji picker is showing: what it has loaded, the search, the columns and the active
 * cell.
 * @module
 */
import type { EmojiSection, PickerEmoji } from "./emoji-catalog.ts";
import type { EmojiState } from "./emoji-state.svelte.ts";
import { type Loaded, PickerLoader } from "./picker-load.ts";
import { gridMap } from "./picker-nav.ts";
import { type PickerRows, pickerRows, searchRows } from "./picker-rows.ts";
import { withRecentSection } from "./picker-view.ts";
import { moveInGrid } from "./roving.ts";
import type { EmojiSuggestion } from "./suggestions.ts";

/** The cell with the cursor: a row's index among the items, and a column in it. */
type Active = { readonly rows: PickerRows; readonly index: number; readonly col: number };

/** The active cell and its emoji. */
export type ActiveCell = {
    readonly key: string;
    readonly index: number;
    readonly col: number;
    readonly emoji: PickerEmoji;
};

/** The emoji picker's state for one composer. */
export class PickerState {
    readonly #emoji: () => EmojiState;
    readonly #loader = new PickerLoader((state) => (this.#loaded = state));
    #loaded = $state.raw<Loaded>(this.#loader.state);
    #recent = $state.raw<EmojiSuggestion[]>([]);
    #active = $state.raw<Active>();

    /** What is typed in the search field. */
    query = $state("");
    /** How many emoji fit in a row, which the list reports once it has a width. */
    columns = $state(0);

    constructor(emoji: () => EmojiState) {
        this.#emoji = emoji;
    }

    /** Whether the last load failed. */
    readonly failed = $derived(this.#loaded.failed);

    /** Whether the list shows search results. */
    readonly searching = $derived(this.query.trim() !== "");

    /** The sections to browse, the emoji used lately first, none until they are loaded. */
    readonly sections: EmojiSection[] = $derived.by(() => {
        const { catalog } = this.#emoji();
        const { source, sections } = this.#loaded;

        if (sections === undefined || source !== catalog) return [];

        return withRecentSection(sections, this.#recent);
    });

    /** The list's items, for the sections or for the results. */
    readonly rows: PickerRows = $derived.by(() => {
        if (this.columns <= 0) return { items: [], headings: new Map() };

        return this.searching
            ? searchRows(this.#loaded.results ?? [], this.columns)
            : pickerRows(this.sections, this.columns);
    });

    /** Whether there is nothing to show yet. */
    readonly loading = $derived(
        !this.failed &&
            (this.searching ? this.#loaded.results === undefined : this.sections.length === 0),
    );

    /** Whether a search found nothing. */
    readonly empty = $derived(
        !this.failed && this.searching && this.#loaded.results?.length === 0,
    );

    /** What a screen reader hears about the list: it loading, no match or how many were found. */
    readonly status: string = $derived.by(() => {
        if (this.failed) return "";
        if (this.loading) return "Loading emoji…";
        if (this.empty) return `No emoji match “${this.query.trim()}”.`;

        const found = this.searching ? this.#loaded.results?.length : undefined;

        return found === undefined ? "" : `${found} emoji found`;
    });

    readonly #map = $derived(gridMap(this.rows.items));

    /** The cell with the cursor. A search starts on its best result. */
    readonly cell: ActiveCell | undefined = $derived.by(() => {
        const { items } = this.rows;
        const active = this.#active;
        const first = this.searching ? this.#map.items[0] : undefined;
        const index = active?.rows === this.rows ? active.index : first;
        const col = active?.rows === this.rows ? active.col : 0;
        const item = index === undefined ? undefined : items[index];
        const emoji = item?.kind === "row" ? item.emoji[col] : undefined;

        return item?.kind === "row" && index !== undefined && emoji !== undefined
            ? { key: item.key, index, col, emoji }
            : undefined;
    });

    /** Starts from the top: nothing typed, the recent emoji as they are now, the sections loading. */
    open(): void {
        this.query = "";
        this.#active = undefined;
        this.#recent = this.#emoji().recent;
        this.#loader.open(this.#emoji().catalog);
    }

    /** Searches for `text`, or goes back to the sections if it is empty. */
    search(text: string): void {
        this.query = text;
        this.#active = undefined;
        this.#loader.search(this.#emoji().catalog, text);
    }

    /** Tries the last load again. */
    retry(): void {
        this.#loader.retry(this.#emoji().catalog, this.query);
    }

    /** Makes the cell at `col` of the row at item `index` the active one. */
    point(index: number, col: number): void {
        if (this.cell?.index === index && this.cell.col === col) return;

        this.#active = { rows: this.rows, index, col };
    }

    /** Moves the active cell by `key`, and returns the item to scroll to, if it moved. */
    move(key: string): number | undefined {
        const { lengths, items } = this.#map;
        if (lengths.length === 0) return undefined;

        const { cell } = this;
        const to = cell === undefined
            ? { row: 0, col: 0 }
            : moveInGrid(lengths, { row: items.indexOf(cell.index), col: cell.col }, key);
        if (to === undefined) return undefined;

        this.#active = { rows: this.rows, index: items[to.row], col: to.col };

        return items[to.row];
    }
}
