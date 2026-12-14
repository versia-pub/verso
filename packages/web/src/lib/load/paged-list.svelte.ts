/**
 * A list read page by page from the server, which shows what is loading and what failed.
 * @module
 */
import { messageOf } from "../errors.ts";

/** A page of items, like the client's `Page`. */
export type Page<T> = {
    readonly items: readonly T[];
    /** Whether there is an older page. */
    readonly hasNext: boolean;
    next(): Promise<Page<T> | undefined>;
};

/** The items of the pages loaded so far, in the order the server gives them. */
export class PagedList<T extends { readonly id: string }> {
    readonly #first: () => Promise<Page<T>>;
    readonly #accept: (items: readonly T[]) => readonly T[];
    #page: Page<T> | undefined;
    #inflight: Promise<void> | undefined;

    /** The listed items. An item on two pages is listed once. */
    items = $state.raw<readonly T[]>([]);
    loading = $state(false);
    /** Whether there is no older page. */
    done = $state(false);
    /** The message of the last failed load, until the next load. */
    error = $state.raw<string | undefined>(undefined);
    /** Whether the first page has arrived. */
    started = $state(false);

    /**
     * `first` gets the first page. `accept` sees the items of each page before they are listed
     * and returns the ones to list.
     */
    constructor(
        first: () => Promise<Page<T>>,
        accept: (items: readonly T[]) => readonly T[] = (items) => items,
    ) {
        this.#first = first;
        this.#accept = accept;
    }

    /**
     * Adds the next page, or the first. A call while one loads joins it. It never rejects: a
     * failure shows in `error`, and the next call tries the same page again.
     */
    loadMore(): Promise<void> {
        if (this.done) return Promise.resolve();
        if (this.#inflight !== undefined) return this.#inflight;

        this.error = undefined;
        this.loading = true;
        this.#inflight = this.#load().finally(() => {
            this.#inflight = undefined;
            this.loading = false;
        });

        return this.#inflight;
    }

    async #load(): Promise<void> {
        try {
            const page = this.#page === undefined ? await this.#first() : await this.#page.next();

            if (page === undefined) {
                this.done = true;
                return;
            }

            const accepted = this.#accept(page.items);
            this.items = [
                ...new Map([...this.items, ...accepted].map((item) => [item.id, item])).values(),
            ];
            this.#page = page;
            this.started = true;
            this.done = !page.hasNext;
        } catch (error) {
            this.error = messageOf(error);
        }
    }
}
