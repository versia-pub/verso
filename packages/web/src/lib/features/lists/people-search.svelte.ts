/**
 * The people the viewer follows that a typed text finds, to add to a list.
 * @module
 */
import type { Account, Client } from "../../api/mod.ts";
import type { StoreState } from "../../store/state.svelte.ts";
import { wait } from "../../timers.ts";
import { SEARCH_PAUSE } from "../search/query.ts";

/** The most people one search shows. */
const LIMIT = 40;

/** The people found, and the query they are for. */
type Found = { readonly q: string; readonly people: readonly Account[] };

/** What `PeopleSearch` takes besides its client and store. */
export type PeopleSearchOptions = {
    /** Waits `ms` milliseconds, so tests don't. Defaults to `wait`. */
    readonly sleep?: (ms: number) => Promise<void>;
};

/** A search of the followed people, which runs as its text is set. */
export class PeopleSearch {
    #text = $state("");
    #found = $state.raw<Found>();
    #failed = $state(false);
    #searching = $state(false);
    #inflight: AbortController | undefined;
    readonly #client: Pick<Client, "accounts">;
    readonly #store: Pick<StoreState, "store">;
    readonly #sleep: (ms: number) => Promise<void>;

    constructor(
        client: Pick<Client, "accounts">,
        store: Pick<StoreState, "store">,
        { sleep = wait }: PeopleSearchOptions = {},
    ) {
        this.#client = client;
        this.#store = store;
        this.#sleep = sleep;
    }

    get text(): string {
        return this.#text;
    }

    set text(text: string) {
        this.#text = text;
        this.#search();
    }

    /** The people last found, which stay while the next are on their way. */
    get results(): readonly Account[] | undefined {
        return this.#found?.people;
    }

    /** Whether the search for the current text failed. */
    get failed(): boolean {
        return this.#failed;
    }

    /** Whether the results of the current text are still on their way. */
    get searching(): boolean {
        return this.#searching;
    }

    /** Searches for the current text again. */
    retry(): void {
        this.#search();
    }

    /** Drops a search that is still on its way. */
    stop(): void {
        this.#inflight?.abort();
        this.#searching = false;
    }

    #search(): void {
        this.stop();
        this.#failed = false;

        const q = this.#text.trim();
        if (q === "") {
            this.#found = undefined;
            return;
        }
        if (this.#found?.q === q) return;

        const controller = new AbortController();
        this.#inflight = controller;
        this.#searching = true;
        void this.#find(q, controller.signal);
    }

    async #find(q: string, signal: AbortSignal): Promise<void> {
        await this.#sleep(SEARCH_PAUSE);
        if (signal.aborted) return;

        try {
            const people = await this.#client.accounts.search(
                { q, following: true, limit: LIMIT },
                { signal },
            );
            if (signal.aborted) return;

            for (const account of people) this.#store.store.addAccount(account);
            this.#found = { q, people };
        } catch {
            if (signal.aborted) return;

            this.#found = undefined;
            this.#failed = true;
        }
        this.#searching = false;
    }
}
