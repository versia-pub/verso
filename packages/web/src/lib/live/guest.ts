/**
 * The client and store of a signed-out visitor, who has no connection.
 * @module
 */
import { type Client, createClient } from "../api/mod.ts";
import { StatusLookup } from "../store/lookup.ts";
import { StoreState } from "../store/state.svelte.ts";
import { Store } from "../store/store.ts";

/** A client with no token, and a store for what it gets. */
export type Guest = {
    readonly client: Client;
    readonly store: StoreState;
    /** Fetches the statuses the store lacks. */
    readonly lookup: StatusLookup;
};

/** Makes a guest for the instance at `origin`, calling `onLookupError` when fetching statuses fails. */
export const startGuest = (origin: string, onLookupError: (error: unknown) => void): Guest => {
    const client = createClient(origin);
    const store = new StoreState(new Store());

    return {
        client,
        store,
        lookup: new StatusLookup(store.store, (ids) => client.statuses.getMany(ids), onLookupError),
    };
};
