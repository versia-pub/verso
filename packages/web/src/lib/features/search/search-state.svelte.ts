/**
 * What the search field holds: its text, the suggestions for it and the results last asked for.
 * @module
 */
import type { Account, Client, Tag } from "../../api/mod.ts";
import { wait } from "../../session/context.ts";
import type { StoreState } from "../../store/state.svelte.ts";
import { findsPeople, readText, type SearchText } from "./query.ts";
import { SearchResults } from "./results.svelte.ts";

/** How long typing pauses before a search. */
const PAUSE = 150;
/** How many of each kind are suggested. */
const SUGGESTED = 5;

/** The people and tags suggested for a text. */
export type Suggestions = {
    /** The query they are for. */
    readonly for: string;
    readonly people: readonly Account[];
    readonly tags: readonly Tag[];
};

/** What `SearchState` works with. */
export type SearchStateOptions = {
    readonly client: () => Pick<Client, "search" | "accounts"> | undefined;
    readonly store: () => Pick<StoreState, "store" | "feed"> | undefined;
    readonly signedIn: () => boolean;
    /** The origin the app is served from. */
    readonly origin: string;
    /** The instance's domain, once it is known. */
    readonly domain: () => string | undefined;
    /** Waits `ms` milliseconds, so tests don't. Defaults to `wait`. */
    readonly sleep?: (ms: number) => Promise<void>;
};

/** The results last made, what they were made for, and how to end their reactivity. */
type Kept = {
    readonly q: string;
    readonly client: Pick<Client, "search" | "accounts">;
    readonly store: Pick<StoreState, "store" | "feed">;
    readonly results: SearchResults | undefined;
    readonly stop: () => void;
};

/** The one search field of the app, which the desktop and the phone show. */
export class SearchState {
    readonly #options: SearchStateOptions;
    #open = $state(false);
    #text = $state("");
    #suggestions = $state.raw<Suggestions>();
    #failed = $state(false);
    #pending = $state(false);
    #inflight: AbortController | undefined;
    #accountId = $state<string>();
    #kept: Kept | undefined;
    readonly #found = $derived.by(() =>
        readText(this.#text, this.#options.origin, this.#options.domain())
    );

    /** The href of the timeline last shown, which the results go back to. */
    timeline = $state("/explore/local");

    constructor(options: SearchStateOptions) {
        this.#options = options;
    }

    /** Whether the drop-down of suggestions shows. */
    get open(): boolean {
        return this.#open;
    }

    /** The viewer's account the text belongs to, whose change empties the field. */
    get accountId(): string | undefined {
        return this.#accountId;
    }

    get text(): string {
        return this.#text;
    }

    /** What the text asks for. */
    get found(): SearchText | undefined {
        return this.#found;
    }

    get suggestions(): Suggestions | undefined {
        return this.#suggestions;
    }

    /** Whether the last search for suggestions failed. */
    get failed(): boolean {
        return this.#failed;
    }

    /** Whether the shown suggestions aren't those of the current text yet. */
    get searching(): boolean {
        return this.#pending && this.#suggestions?.for !== this.#found?.q;
    }

    /** Takes in what was typed, opens, and searches for suggestions after a pause. */
    type(text: string): void {
        const before = this.#found?.kind;
        this.#drop();
        this.#text = text;
        this.#open = true;
        this.#failed = false;

        const found = this.#found;
        if (found?.kind !== "text" && found?.kind !== "address") {
            this.#suggestions = undefined;
            return;
        }
        // What is suggested for an address doesn't match other text, nor the other way round.
        if (found.kind !== before) this.#suggestions = undefined;

        const controller = new AbortController();
        this.#inflight = controller;
        this.#pending = true;
        void this.#suggest(found, controller.signal);
    }

    /** Empties the field when the viewer's account `id` isn't the one it was. */
    useAccount(id: string | undefined): void {
        // The first account may arrive after a page has filled the field.
        if (this.#accountId !== undefined && id !== this.#accountId) this.clear();
        this.#accountId = id;
    }

    /** Shows `text` in the field, as for the page of its results, without suggestions. */
    show(text: string): void {
        this.clear();
        this.#text = text;
    }

    /** Closes the drop-down and drops a search in flight. The text stays. */
    close(): void {
        this.#open = false;
        this.#drop();
    }

    /** Closes, and empties the field. */
    clear(): void {
        this.close();
        this.#text = "";
        this.#suggestions = undefined;
        this.#failed = false;
    }

    /**
     * The results of a search for `q`, the same ones as last time while `q`, the client and the
     * store are. Undefined without a client or store, or for a blank `q`. Safe in `$derived`.
     */
    resultsFor(q: string): SearchResults | undefined {
        const client = this.#options.client();
        const store = this.#options.store();
        if (client === undefined || store === undefined) return undefined;

        const kept = this.#kept;
        if (kept?.q === q && kept.client === client && kept.store === store) return kept.results;

        const found = readText(q, this.#options.origin, this.#options.domain());
        if (found === undefined) return undefined;

        const signedIn = this.#options.signedIn();
        let results: SearchResults | undefined;
        // Outlives the page that asks, whose end would leave the lists' derived values stale.
        const stop = $effect.root(() => {
            results = new SearchResults({ client, store, signedIn, found });
        });
        kept?.stop();
        this.#kept = { q, client, store, results, stop };

        return results;
    }

    #drop(): void {
        this.#inflight?.abort();
        this.#pending = false;
    }

    async #suggest(
        found: Extract<SearchText, { kind: "text" | "address" }>,
        signal: AbortSignal,
    ): Promise<void> {
        await (this.#options.sleep ?? wait)(PAUSE);
        if (signal.aborted) return;

        const client = this.#options.client();
        const store = this.#options.store();
        if (client === undefined || store === undefined) {
            this.#pending = false;
            return;
        }

        const { q, kind } = found;
        const ask = (type: "accounts" | "hashtags") =>
            client.search({ q, type, limit: SUGGESTED }, { signal });

        const [people, tags] = await Promise.allSettled([
            findsPeople(found, this.#options.signedIn()) ? ask("accounts") : undefined,
            kind === "address" ? undefined : ask("hashtags"),
        ]);
        if (signal.aborted) return;

        this.#pending = false;
        const accounts = people.status === "fulfilled" ? people.value?.accounts : undefined;
        const hashtags = tags.status === "fulfilled" ? tags.value?.hashtags : undefined;
        if (accounts === undefined && hashtags === undefined) {
            this.#suggestions = undefined;
            this.#failed = true;
            return;
        }

        for (const account of accounts ?? []) store.store.addAccount(account);
        this.#suggestions = { for: q, people: accounts ?? [], tags: hashtags ?? [] };
    }
}
