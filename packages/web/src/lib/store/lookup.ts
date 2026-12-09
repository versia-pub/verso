/**
 * Fetches the statuses the store lacks, such as a reply's parent, in batches.
 * @module
 */
import type { Status } from "../api/mod.ts";
import type { Store } from "./store.ts";

/** The most ids the server takes in one request. */
const BATCH = 20;

/** Fetches statuses by id into a store, and notes which ones the server doesn't have. */
export class StatusLookup {
    readonly #store: Store;
    readonly #fetchMany: (ids: readonly string[]) => Promise<readonly Status[]>;
    readonly #onError: (error: unknown) => void;
    readonly #queued = new Set<string>();
    /** The ids requested before, which are not asked for again. */
    readonly #asked = new Set<string>();

    constructor(
        store: Store,
        fetchMany: (ids: readonly string[]) => Promise<readonly Status[]>,
        onError: (error: unknown) => void,
    ) {
        this.#store = store;
        this.#fetchMany = fetchMany;
        this.#onError = onError;
    }

    /** Asks for the status unless the store has it, it is missing, or a request for it was made. */
    want(id: string): void {
        if (this.#store.status(id) !== undefined || this.#store.missing(id)) return;
        if (this.#asked.has(id)) return;

        this.#asked.add(id);
        this.#queued.add(id);
        if (this.#queued.size === 1) queueMicrotask(() => this.#flush());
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
            const statuses = await this.#fetchMany(ids);
            this.#store.addStatuses(statuses);

            const found = new Set(statuses.map((status) => status.id));
            this.#store.markMissing(ids.filter((id) => !found.has(id)));
        } catch (error) {
            this.#onError(error);
        }
    }
}
