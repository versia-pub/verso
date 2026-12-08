/**
 * A stored value as the UI reads it: reading `current` updates what read it when it changes.
 * @module
 */
import { createSubscriber } from "svelte/reactivity";
import type { Stored } from "./stored.ts";

/** A `Stored` whose value is reactive. */
export class StoredState<T> {
    readonly #stored: Stored<T>;
    readonly #track: () => void;

    constructor(stored: Stored<T>) {
        this.#stored = stored;
        this.#track = createSubscriber((update) => stored.listen(update));
    }

    get current(): T {
        this.#track();

        return this.#stored.get();
    }

    set current(value: T) {
        this.#stored.set(value);
    }
}
