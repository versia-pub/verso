import { credentialAccount } from "../api/testing.ts";
import type { KeyValueStore, SessionContext } from "./context.ts";

/** A `Storage` kept in memory. */
export const memoryStore = (items: Record<string, string> = {}): KeyValueStore & {
    readonly items: Map<string, string>;
} => {
    const map = new Map(Object.entries(items));

    return {
        items: map,
        getItem: (key) => map.get(key) ?? null,
        setItem: (key, value) => void map.set(key, value),
        removeItem: (key) => void map.delete(key),
    };
};

/** A request a fake instance saw. */
export type Seen = {
    readonly method: string;
    readonly url: URL;
    readonly body: string;
    readonly headers: Headers;
};

/** What a fake instance answers with. */
export type Reply = { readonly status?: number; readonly body?: unknown };

/** A fetch that answers `method path` from `replies`, and records every request. */
export const fakeInstance = (replies: Record<string, Reply | (() => Reply)>): {
    readonly fetch: typeof globalThis.fetch;
    readonly seen: Seen[];
} => {
    const seen: Seen[] = [];
    const fetch = (input: URL | string | Request, init?: RequestInit): Promise<Response> => {
        const url = new URL(input instanceof Request ? input.url : input);
        const method = init?.method ?? "GET";
        const body = String(init?.body ?? "");
        seen.push({ method, url, body, headers: new Headers(init?.headers) });

        const reply = replies[`${method} ${url.pathname}`];
        if (reply === undefined) throw new Error(`Unexpected request: ${method} ${url.pathname}`);
        const { status = 200, body: json = {} } = typeof reply === "function" ? reply() : reply;

        return Promise.resolve(Response.json(json, { status }));
    };

    return { fetch, seen };
};

/** A session on a fake instance, whose waits are recorded in `sleeps` and end at once. */
export const testContext = (
    replies: Record<string, Reply | (() => Reply)> = {},
): SessionContext & { readonly seen: Seen[]; readonly sleeps: number[] } => {
    const { fetch, seen } = fakeInstance(replies);
    const sleeps: number[] = [];

    return {
        accounts: memoryStore(),
        pending: memoryStore(),
        origin: "https://social.example",
        fetch,
        sleep: (ms) => {
            sleeps.push(ms);

            return Promise.resolve();
        },
        seen,
        sleeps,
    };
};

/** The answer `verify_credentials` gives for account `id` and `acct`. */
export const credentials = (id: string, acct: string): Reply => ({
    body: credentialAccount({ id, acct }),
});
