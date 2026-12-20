/**
 * The load of a page's one thing, which starts when the page can load, resets when its key or scope
 * changes, and can be retried.
 * @module
 */
import { untrack } from "svelte";

/** What went wrong loading the thing under `key`. */
export type PageProblem<K> = {
    readonly key: K;
    /** Missing: the server has no such thing for the viewer. Failed: the request failed. */
    readonly kind: "missing" | "failed";
};

type Options<K, T> = {
    /** The key to load, or `undefined` while the page can't load. What it reads reruns the load. */
    key: () => K | undefined;
    /** What resets the page when it changes, like the store. What it reads reruns the load too. */
    scope: () => unknown;
    /** Loads `key`. Gives `undefined` when the server has no such thing. Reads aren't tracked. */
    load: (key: K, signal: AbortSignal) => Promise<T | undefined>;
    /** A value kept from an earlier visit, shown at once while `key` loads again as a refresh. */
    cached?: (key: K) => T | undefined;
    /** Called once a load shows, with whether it was the first for this key and scope. */
    onload?: (value: T, first: boolean, signal: AbortSignal) => void;
    /** Called, in place of recording a problem, when a load after the first fails. */
    onrefreshfail?: () => void;
};

/** One page's load. Create it while a component initialises, since it starts an effect. */
export class PageLoad<K, T> {
    #scope: unknown;
    #attempt = $state(0);

    /** The last value loaded, and the key it is for. */
    loaded = $state.raw<{ readonly key: K; readonly value: T }>();
    /** The last problem, cleared when a load shows. */
    problem = $state.raw<PageProblem<K>>();

    constructor(options: Options<K, T>) {
        $effect(() => {
            const key = options.key();
            const scope = options.scope();
            void this.#attempt;
            if (key === undefined) return;

            const controller = new AbortController();
            const { signal } = controller;
            let first = scope !== this.#scope || untrack(() => this.loaded?.key) !== key;
            if (first) {
                const hit = untrack(() => options.cached?.(key));
                this.#scope = scope;
                this.loaded = hit === undefined ? undefined : { key, value: hit };
                this.problem = undefined;
                first = hit === undefined;
            }

            void this.#run(options, key, first, signal);

            return () => controller.abort();
        });
    }

    /** Loads again, as the same page. */
    retry(): void {
        this.#attempt++;
    }

    async #run(options: Options<K, T>, key: K, first: boolean, signal: AbortSignal): Promise<void> {
        let value: T | undefined;
        try {
            value = await untrack(() => options.load(key, signal));
        } catch {
            if (signal.aborted) return;

            if (!first && options.onrefreshfail !== undefined) options.onrefreshfail();
            else this.problem = { key, kind: "failed" };

            return;
        }
        if (signal.aborted) return;

        if (value === undefined) {
            this.loaded = undefined;
            this.problem = { key, kind: "missing" };

            return;
        }

        this.loaded = { key, value };
        this.problem = undefined;
        options.onload?.(value, first, signal);
    }
}
