/**
 * Where each history entry's page was scrolled to, by the entry's key, kept over a reload.
 * @module
 */
import { z } from "zod";
import type { KeyValueStore } from "../session/context.ts";
import { lenientArray, type Stored, stored } from "../session/stored.ts";

type Places = ReadonlyMap<string, number>;

const kept = (store: KeyValueStore): Stored<[string, number][]> =>
    stored(store, "verso.places", lenientArray(z.tuple([z.string(), z.number()])), []);

/** The places `store` has, which are none if it is blocked. */
export const loadPlaces = (store: KeyValueStore): Map<string, number> => {
    try {
        return new Map(kept(store).get());
    } catch {
        return new Map();
    }
};

/** Keeps the places of the entries in `keys` with `store`. */
export const savePlaces = (
    store: KeyValueStore,
    places: Places,
    keys: readonly string[],
): void => {
    try {
        kept(store).set([...places].filter(([key]) => keys.includes(key)));
    } catch {
        // Full or blocked storage only loses the places over a reload.
    }
};
