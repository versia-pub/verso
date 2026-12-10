/**
 * What the tests of the composer share: a composer on a fake instance, with the session, the
 * toasts and the store it reads.
 * @module
 */
import { createClient, type Status } from "../../api/mod.ts";
import { type Draft, emptyDraft, saveDraft } from "./drafts.ts";
import { addAccount, type StoredAccount, switchTo } from "../../session/accounts.ts";
import { credentials, memoryStore, type Reply, testContext } from "../../session/testing.ts";
import type { ComposerTarget } from "../../ui/app-context.ts";
import { importRunes } from "../../testing/runes.ts";

const { ComposerState } = await importRunes<typeof import("./composer-state.svelte.ts")>(
    import.meta.resolve("./composer-state.svelte.ts"),
);
const { Session } = await importRunes<typeof import("../../session/state.svelte.ts")>(
    import.meta.resolve("../../session/state.svelte.ts"),
);
const { ToastsState } = await importRunes<typeof import("../../ui/toasts.svelte.ts")>(
    import.meta.resolve("../../ui/toasts.svelte.ts"),
);

/** Two accounts that can be signed in. */
export const alice: StoredAccount = { id: "1", acct: "alice", token: "token-a" };
export const bob: StoredAccount = { id: "2", acct: "bob", token: "token-b" };

/** A request the fake instance took. */
export type Call = { readonly method: string; readonly path: string; readonly body: string };

/** What a route answers with, which may wait, and the signal that aborts its request. */
export type Route = Reply | ((signal: AbortSignal | undefined) => Reply | Promise<Reply>);

/** A promise that is settled from outside. */
export const gate = <T>(): { promise: Promise<T>; open: (value: T) => void } => {
    const { promise, resolve } = Promise.withResolvers<T>();

    return { promise, open: resolve };
};

/** A fetch that answers `method path` from `routes`, and records every request. */
const fakeServer = (routes: Record<string, Route>) => {
    const seen: Call[] = [];
    const fetch = async (input: URL | string | Request, init?: RequestInit): Promise<Response> => {
        const url = new URL(input instanceof Request ? input.url : input);
        const call = {
            method: init?.method ?? "GET",
            path: url.pathname,
            body: String(init?.body ?? ""),
        };
        seen.push(call);

        const route = routes[`${call.method} ${call.path}`];
        if (route === undefined) throw new Error(`Unexpected request: ${call.method} ${call.path}`);

        const signal = init?.signal ?? undefined;
        const aborted = new Promise<never>((_, reject) => {
            signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
        });
        const answer = typeof route === "function" ? route(signal) : route;
        const { status = 200, body = {} } = await Promise.race([answer, aborted]);

        return Response.json(body, { status });
    };

    return { fetch, seen };
};

/** What `composer` sets up. */
export type SetupOptions = {
    /** The signed-in accounts. The first is current unless `current` says otherwise. */
    readonly accounts?: readonly StoredAccount[];
    readonly current?: string;
    readonly target?: ComposerTarget;
    readonly askAlt?: boolean;
    /** The instance's answers, by `method path`. */
    readonly routes?: Record<string, Route>;
    /** What the device already holds. */
    readonly store?: ReturnType<typeof memoryStore>;
};

/** Saves `fields` as a draft of the account `accountId`, which has the id the composer opens. */
export const saveFor = (
    store: ReturnType<typeof memoryStore>,
    accountId: string,
    fields: Partial<Draft>,
): Draft => saveDraft(store, accountId, { ...emptyDraft("public"), id: "new", ...fields });

/** A composer, and what it called. Disposing of it, with `using`, saves what it holds. */
export type TestComposer = Disposable & {
    readonly state: InstanceType<typeof ComposerState>;
    readonly store: ReturnType<typeof memoryStore>;
    /** The requests the instance took. */
    readonly seen: readonly Call[];
    readonly posted: { status: Status; accountId: string }[];
    /** What the composer set the editor's text to. */
    readonly texts: string[];
    /** How many times a scheduled post was taken. */
    scheduled(): number;
    /** The messages shown, oldest first. */
    messages(): string[];
};

/** A composer signed in as `current`. */
export const composer = async (options: SetupOptions = {}): Promise<TestComposer> => {
    const { accounts = [alice], target, askAlt, routes = {}, store = memoryStore() } = options;
    const current = options.current ?? accounts[0]?.id ?? "";
    const context = testContext({
        "GET /api/v1/accounts/verify_credentials": credentials(
            current,
            accounts.find(({ id }) => id === current)?.acct ?? "",
        ),
    });
    const session = new Session(context, () => {});

    for (const account of accounts) addAccount(context, account);
    if (current !== "") switchTo(context, current);
    await session.start();

    const server = fakeServer(routes);
    const token = accounts.find(({ id }) => id === current)?.token;
    const toasts = new ToastsState();
    const posted: { status: Status; accountId: string }[] = [];
    const texts: string[] = [];
    let scheduled = 0;
    const state = new ComposerState({
        app: {
            session,
            instance: undefined,
            client: createClient("https://social.example", { token, fetch: server.fetch }),
            toasts,
        },
        target: target && (() => target),
        setText: (text) => texts.push(text),
        onPosted: (status, accountId) => posted.push({ status, accountId }),
        onScheduled: () => scheduled++,
        askAlt,
        store,
    });

    return {
        state,
        store,
        seen: server.seen,
        posted,
        texts,
        scheduled: () => scheduled,
        messages: () => toasts.items.map(({ message }) => message),
        [Symbol.dispose]: (): void => state.destroy(),
    };
};

/** An image file of `bytes` bytes. */
export const png = (name = "a.png", bytes = 1): File =>
    new File([new Uint8Array(bytes)], name, { type: "image/png" });

/** The time `minutes` from now, as ISO 8601. */
export const minutesAhead = (minutes: number): string =>
    new Date(Date.now() + minutes * 60_000).toISOString();
