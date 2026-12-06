import { type Client, createClient } from "../api/mod.ts";

/** The part of `Storage` the session uses, so tests can pass a fake. */
export type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** What the session works with. */
export type SessionContext = {
    /** Where the signed-in accounts are kept for good, like `localStorage`. */
    readonly accounts: KeyValueStore;
    /** Where a login is kept until it comes back, like `sessionStorage`. */
    readonly pending: KeyValueStore;
    /** The instance's origin, which is also where the app is served from. */
    readonly origin: string;
    readonly fetch?: typeof globalThis.fetch;
    /** Waits `ms` milliseconds, so tests don't. Defaults to `wait`. */
    readonly sleep?: (ms: number) => Promise<void>;
};

/** Resolves after `ms` milliseconds. */
export const wait = (ms: number): Promise<void> =>
    new Promise((resolve) => setTimeout(resolve, ms));

/** The public app every instance has, that the web app logs in as. */
export const clientId = "verso-web";

/** A client for the instance, signed in with `token` if there is one. */
export const clientFor = (context: SessionContext, token?: string): Client =>
    createClient(context.origin, { token, fetch: context.fetch });
