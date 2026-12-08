/**
 * What the emoji picker has loaded from the catalog: the sections, or the results of a search.
 * @module
 */
import type { EmojiCatalog, EmojiSection, PickerEmoji } from "./emoji-catalog.ts";

/** What the picker needs from the catalog. */
export type PickerSource = Pick<EmojiCatalog, "sections" | "search">;

/** What has loaded so far. */
export type Loaded = {
    /** The catalog the sections came from. */
    readonly source: PickerSource | undefined;
    readonly sections: readonly EmojiSection[] | undefined;
    /** The results for the latest search, none while it is loading or if nothing is searched. */
    readonly results: readonly PickerEmoji[] | undefined;
    /** Whether the latest load failed. */
    readonly failed: boolean;
};

/**
 * Loads sections and search results, and reports each change to `onChange` with the new state.
 * The latest call wins, so a slow load never replaces what a newer call asked for.
 */
export class PickerLoader {
    readonly #onChange: (state: Loaded) => void;
    #run = 0;
    #state: Loaded = { source: undefined, sections: undefined, results: undefined, failed: false };

    constructor(onChange: (state: Loaded) => void) {
        this.#onChange = onChange;
    }

    /** What has loaded so far. */
    get state(): Loaded {
        return this.#state;
    }

    /** Starts again with nothing searched, loading the sections if `source` has none here yet. */
    open(source: PickerSource | undefined): void {
        this.#run++;
        this.#set({ results: undefined, failed: false });
        this.#sectionsOf(source);
    }

    /** Searches for `text`, or goes back to the sections if it is blank. */
    search(source: PickerSource | undefined, text: string): void {
        this.#set({ failed: false });

        if (text.trim() !== "") {
            void this.#load(source, text.trim());

            return;
        }

        this.#run++;
        this.#set({ results: undefined });
        this.#sectionsOf(source);
    }

    /** Tries the last load again, for the search `text` or the sections if it is blank. */
    retry(source: PickerSource | undefined, text: string): void {
        this.#set({ failed: false });
        void this.#load(source, text.trim());
    }

    #sectionsOf(source: PickerSource | undefined): void {
        const { source: loaded, sections } = this.#state;
        if (loaded !== source || sections === undefined || sections.length === 0) {
            void this.#load(source, "");
        }
    }

    #set(change: Partial<Loaded>): void {
        this.#state = { ...this.#state, ...change };
        this.#onChange(this.#state);
    }

    async #load(source: PickerSource | undefined, text: string): Promise<void> {
        if (source === undefined) return;

        const run = ++this.#run;

        try {
            if (text === "") {
                const sections = await source.sections();
                if (run === this.#run) this.#set({ source, sections });
            } else {
                const results = await source.search(text);
                if (run === this.#run) this.#set({ results });
            }
        } catch {
            if (run === this.#run) this.#set({ failed: true });
        }
    }
}
