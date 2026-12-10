/**
 * A value kept as JSON in browser storage, read through a schema, that tells when it changes.
 * @module
 */
import { z } from "zod";
import type { KeyValueStore } from "./context.ts";

/** A value kept under one key of a store. */
export type Stored<T> = {
    /** The value, or the fallback if there is none or it isn't what the schema accepts. */
    get(): T;
    /** Saves `value` and tells the listeners. Throws if the storage is full or blocked. */
    set(value: T): void;
    /** Deletes the value and tells the listeners. */
    remove(): void;
    /** Calls `onChange` when the value may have changed, here or in another tab. Returns a stop. */
    listen(onChange: () => void): () => void;
};

/** The listeners by store and key, so every handle on a key hears the others' changes. */
const registry = new WeakMap<KeyValueStore, Map<string, Set<() => void>>>();

const listenersOf = (store: KeyValueStore, key: string): Set<() => void> => {
    const keys = registry.get(store) ?? new Map<string, Set<() => void>>();
    registry.set(store, keys);

    const listeners = keys.get(key) ?? new Set<() => void>();
    keys.set(key, listeners);

    return listeners;
};

const notify = (store: KeyValueStore, key: string): void => {
    for (const listener of [...listenersOf(store, key)]) listener();
};

/** `globalThis` where it takes events, which is a browser window. */
const defaultEvents = (): EventTarget | undefined =>
    typeof globalThis.addEventListener === "function" ? globalThis : undefined;

/** The value at `key` of `store`, parsed again only when its text changes. */
export const stored = <T>(
    store: KeyValueStore,
    key: string,
    schema: z.ZodType<T>,
    fallback: T,
    /** `events` is where other tabs' `storage` events arrive, the window by default. */
    options: { readonly events?: EventTarget } = {},
): Stored<T> => {
    const events = options.events ?? defaultEvents();
    const mine = new Set<() => void>();
    let cached: { readonly raw: string | null; readonly value: T } | undefined;

    const parse = (raw: string | null): T => {
        if (raw === null) return fallback;

        try {
            const parsed = schema.safeParse(JSON.parse(raw));

            return parsed.success ? parsed.data : fallback;
        } catch {
            return fallback;
        }
    };

    const onStorage: EventListener = (event) => {
        const { key: changed, storageArea } = event as Event & {
            readonly key: string | null;
            readonly storageArea: unknown;
        };
        if (storageArea !== store || (changed !== null && changed !== key)) return;

        for (const listener of [...mine]) listener();
    };

    return {
        get: () => {
            const raw = store.getItem(key);
            if (cached === undefined || cached.raw !== raw) cached = { raw, value: parse(raw) };

            return cached.value;
        },
        set: (value) => {
            store.setItem(key, JSON.stringify(value));
            notify(store, key);
        },
        remove: () => {
            store.removeItem(key);
            notify(store, key);
        },
        listen: (onChange) => {
            // A new function each time, so listening twice with one function gives two stops.
            const listener = () => onChange();
            const shared = listenersOf(store, key);

            if (mine.size === 0) events?.addEventListener("storage", onStorage);
            mine.add(listener);
            shared.add(listener);

            return () => {
                if (!mine.delete(listener)) return;

                shared.delete(listener);
                if (mine.size === 0) events?.removeEventListener("storage", onStorage);
            };
        },
    };
};

/** A schema for a list that drops the entries `item` rejects, and rejects what isn't a list. */
export const lenientArray = <T>(item: z.ZodType<T>): z.ZodType<T[]> =>
    z.array(z.unknown()).transform((entries) =>
        entries.flatMap((entry) => {
            const parsed = item.safeParse(entry);

            return parsed.success ? [parsed.data] : [];
        })
    );

/**
 * `get()`, which is `localStorage` unless told otherwise. If the browser blocks access to it, a
 * store whose every call throws, so the failure shows where the store is used.
 */
export const deviceStore = (get: () => KeyValueStore = () => localStorage): KeyValueStore => {
    try {
        return get();
    } catch (error) {
        const fail = (): never => {
            throw error;
        };

        return { getItem: fail, setItem: fail, removeItem: fail };
    }
};
