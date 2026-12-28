/**
 * The client and store of a signed-out visitor, who has no connection.
 * @module
 */
import { type Client, createClient } from "../api/mod.ts";
import { type LookupFailure, type StatusLookup, storeWithLookup } from "../store/lookup.ts";
import { StoreState } from "../store/state.svelte.ts";

/** A client with no token, and a store for what it gets. */
export type Guest = {
    readonly client: Client;
    readonly store: StoreState;
    /** Fetches the statuses the store lacks. */
    readonly lookup: StatusLookup;
};

/** Makes a guest for the instance at `origin`, calling `onLookupError` when fetching statuses fails. */
export const startGuest = (origin: string, onLookupError: LookupFailure): Guest => {
    const client = createClient(origin);
    const { store, lookup } = storeWithLookup(client.statuses, onLookupError);

    return { client, store: new StoreState(store), lookup };
};
