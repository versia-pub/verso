/**
 * Runs effects in a test, where there is no component to own them.
 * @module
 */

/** Runs `run` in an effect root, so its effects run. Returns the function that ends them. */
export const inRoot = (run: () => void): () => void =>
    $effect.root(() => {
        run();
    });

/** What `read` gives inside a `$derived`, where Svelte forbids writing state. */
export const derive = <T>(read: () => T): T => {
    const value = $derived.by(read);

    return value;
};

/** Runs `read` in an effect. `seen` has what it read each time it ran, and `stop` ends it. */
export const observe = <T>(read: () => T): { readonly seen: T[]; readonly stop: () => void } => {
    const seen: T[] = [];
    const stop = inRoot(() => {
        $effect(() => void seen.push(read()));
    });

    return { seen, stop };
};

/** A reactive value, for a test to change what an effect reads. */
export class Cell<T> {
    value = $state.raw<T>();

    constructor(value?: T) {
        this.value = value;
    }
}
