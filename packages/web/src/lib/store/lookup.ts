/**
 * Fetches the statuses the store lacks, such as a reply's parent, in batches.
 * @module
 */
import type { Client, Status } from "../api/mod.ts";
import { Store } from "./store.ts";

/** The most ids the server takes in one request. */
const BATCH = 20;

/**
 * Told when a request for posts fails. `again` asks for all that have failed, and rejects if that
 * does.
 */
export type LookupFailure = (error: unknown, again: () => Promise<void>) => void;

/** Fetches statuses by id into a store, and notes which ones the server doesn't have. */
export class StatusLookup {
    readonly #store: Store;
    readonly #fetchMany: (ids: readonly string[]) => Promise<readonly Status[]>;
    readonly #onError: LookupFailure;
    /** The ids whose latest request failed. */
    readonly #failed = new Set<string>();
    readonly #queued = new Set<string>();
    /** The ids requested before, which are not asked for again, and when each request settles. */
    readonly #asked = new Map<string, PromiseWithResolvers<void>>();
    /** The ids the store had saved copies of, which one request each replaces. */
    readonly #saved = new Set<string>();

    constructor(
        store: Store,
        fetchMany: (ids: readonly string[]) => Promise<readonly Status[]>,
        onError: LookupFailure,
    ) {
        this.#store = store;
        this.#fetchMany = fetchMany;
        this.#onError = onError;
    }

    /**
     * Notes that the store has only saved copies of `ids`, so the next `load` asks for each once
     * more. One that the server no longer has then leaves the store. Call it before any request.
     */
    recheck(ids: readonly string[]): void {
        for (const id of ids) this.#saved.add(id);
    }

    /** Asks for the status unless the store has it, it is missing, or a request for it was made. */
    want(id: string): void {
        if (!this.#known(id)) void this.#ask(id);
    }

    /**
     * Asks for each status as `want` does, and for the saved ones, and resolves once none that the
     * store lacks is being fetched. It never rejects.
     */
    async load(ids: readonly string[]): Promise<void> {
        const lacking = ids.filter((id) => !this.#known(id));
        for (const id of ids) if (this.#saved.has(id)) void this.#ask(id);

        await Promise.all(lacking.map((id) => this.#ask(id)));
    }

    #known(id: string): boolean {
        return this.#store.status(id) !== undefined || this.#store.missing(id);
    }

    #ask(id: string): Promise<void> {
        const asked = this.#asked.get(id);
        if (asked !== undefined) return asked.promise;

        const settled = Promise.withResolvers<void>();
        this.#asked.set(id, settled);
        this.#queued.add(id);
        if (this.#queued.size === 1) queueMicrotask(() => this.#flush());

        return settled.promise;
    }

    #flush(): void {
        const ids = [...this.#queued];
        this.#queued.clear();

        for (let start = 0; start < ids.length; start += BATCH) {
            void this.#request(ids.slice(start, start + BATCH));
        }
    }

    async #request(ids: readonly string[]): Promise<void> {
        try {
            await this.#take(ids);
        } catch (error) {
            for (const id of ids) this.#failed.add(id);
            this.#onError(error, () => this.#again());
        } finally {
            for (const id of ids) this.#asked.get(id)?.resolve();
        }
    }

    /** Asks for the posts of every failed request. */
    async #again(): Promise<void> {
        const ids = [...this.#failed];
        for (let start = 0; start < ids.length; start += BATCH) {
            const batch = ids.slice(start, start + BATCH);
            await this.#take(batch);
            for (const id of batch) this.#failed.delete(id);
        }
    }

    /** Asks the server for `ids`, and stores what it says of them. */
    async #take(ids: readonly string[]): Promise<void> {
        const statuses = await this.#fetchMany(ids);
        // One deleted during the request mustn't come back.
        this.#store.addStatuses(statuses.filter(({ id }) => !this.#store.missing(id)));

        const found = new Set(statuses.map((status) => status.id));
        const gone = ids.filter((id) => !found.has(id));
        for (const id of gone) if (this.#saved.has(id)) this.#store.removeStatus(id);
        this.#store.markMissing(gone);
    }
}

/**
 * Makes a store whose feeds wait for a lookup that asks `statuses`, which calls `onError` when that
 * fails.
 */
export const storeWithLookup = (
    statuses: Pick<Client["statuses"], "getMany">,
    onError: LookupFailure,
): { readonly store: Store; readonly lookup: StatusLookup } => {
    const store = new Store((ids) => lookup.load(ids));
    // The type breaks the inference cycle between the store and the lookup.
    const lookup: StatusLookup = new StatusLookup(store, (ids) => statuses.getMany(ids), onError);

    return { store, lookup };
};
