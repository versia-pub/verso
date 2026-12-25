/**
 * Which cached entities hold which, and who is told when the one at a key changes.
 * @module
 */

/** Tells the listeners of a key when the entity at it, or one that it holds, changes. */
export class Changes {
    /** The keys of what holds the entity at a key, which change when it does. */
    readonly #holders = new Map<string, Set<string>>();
    /** The keys of what the entity at a key holds, the other way round from `#holders`. */
    readonly #holding = new Map<string, Set<string>>();
    /** The keys changed during the add in progress, and how many adds are nested in it. */
    readonly #pending = new Set<string>();
    #depth = 0;
    readonly #listeners = new Map<string, Set<() => void>>();
    readonly #drop: (key: string) => void;

    /** `drop` is called with each key that a change reaches, before any listener is told. */
    constructor(drop: (key: string) => void) {
        this.#drop = drop;
    }

    /** Calls `fn` when what is at `key` changes, until the function returned is called. */
    listen(key: string, fn: () => void): () => void {
        const listeners = this.#listeners.get(key) ?? new Set();
        listeners.add(fn);
        this.#listeners.set(key, listeners);

        return () => {
            listeners.delete(fn);
            if (listeners.size === 0 && this.#listeners.get(key) === listeners) {
                this.#listeners.delete(key);
            }
        };
    }

    /** Records that the entity at `key` changed during the add in progress. */
    mark(key: string): void {
        this.#pending.add(key);
    }

    /** Records that the entity at `key` is part of the one at `holder`. */
    addHolder(key: string, holder: string): void {
        const holders = this.#holders.get(key) ?? new Set();
        holders.add(holder);
        this.#holders.set(key, holders);

        const held = this.#holding.get(holder) ?? new Set();
        held.add(key);
        this.#holding.set(holder, held);
    }

    /** The keys of what holds the entity at `key`. */
    holdersOf(key: string): string[] {
        return [...(this.#holders.get(key) ?? [])];
    }

    /** Forgets what holds the entity at `key`, for one that is removed. */
    forgetHolders(key: string): void {
        this.#holders.delete(key);
    }

    /** Forgets what the entity at `holder` holds, so that changes of it no longer reach `holder`. */
    release(holder: string): void {
        for (const held of this.#holding.get(holder) ?? []) {
            const holders = this.#holders.get(held);
            holders?.delete(holder);
            if (holders?.size === 0) this.#holders.delete(held);
        }

        this.#holding.delete(holder);
    }

    /** Runs an add, then drops and tells once each key it changed, however deeply nested. */
    batch<T>(add: () => T): T {
        this.#depth++;

        try {
            return add();
        } finally {
            if (--this.#depth === 0) {
                const keys = [...this.#pending];
                this.#pending.clear();
                this.changed(keys);
            }
        }
    }

    /** Drops what is rebuilt at `keys` and at what holds them, then tells their listeners. */
    changed(keys: readonly string[]): void {
        const seen = new Set<string>();
        const visit = (key: string): void => {
            if (seen.has(key)) return;
            seen.add(key);

            this.#drop(key);
            for (const holder of this.#holders.get(key) ?? []) visit(holder);
        };

        for (const key of keys) visit(key);
        for (const key of seen) this.emit(key);
    }

    /** Tells the listeners of `key`, and of no key that holds it. */
    emit(key: string): void {
        for (const fn of [...(this.#listeners.get(key) ?? [])]) fn();
    }
}
