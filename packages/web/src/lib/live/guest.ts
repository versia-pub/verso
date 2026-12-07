/**
 * The client and store of a signed-out visitor, who has no connection.
 * @module
 */
import { type Client, createClient } from "../api/mod.ts";
import { StoreState } from "../store/state.svelte.ts";
import { Store } from "../store/store.ts";

/** A client with no token, and a store for what it gets. */
export type Guest = {
    readonly client: Client;
    readonly store: StoreState;
};

/** Makes a guest for the instance at `origin`. */
export const startGuest = (origin: string): Guest => ({
    client: createClient(origin),
    store: new StoreState(new Store()),
});
