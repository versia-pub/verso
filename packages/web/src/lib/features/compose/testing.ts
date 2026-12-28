/**
 * What the tests of the composer share: a composer on a fake instance, with the session, the
 * toasts, the outbox and the store it reads.
 * @module
 */
import { createClient, type Status } from "../../api/mod.ts";
import { type Draft, emptyDraft, listDrafts, saveDraft } from "./drafts.ts";
import { addAccount, type StoredAccount, switchTo } from "../../session/accounts.ts";
import { credentials, memoryStore, type Reply, testContext } from "../../session/testing.ts";
import { Store } from "../../store/store.ts";
import type { ComposerTarget } from "./target.ts";
import { importRunes } from "../../testing/runes.ts";
import { settle } from "../../live/testing.ts";
import { Toasts } from "../../ui/toasts.ts";

const { ComposerState } = await importRunes<typeof import("./composer-state.svelte.ts")>(
    import.meta.resolve("./composer-state.svelte.ts"),
);
const { Session } = await importRunes<typeof import("../../session/state.svelte.ts")>(
    import.meta.resolve("../../session/state.svelte.ts"),
);
const { Outbox } = await importRunes<typeof import("../../app/outbox.svelte.ts")>(
    import.meta.resolve("../../app/outbox.svelte.ts"),
);
const { StoreState } = await importRunes<typeof import("../../store/state.svelte.ts")>(
    import.meta.resolve("../../store/state.svelte.ts"),
);
const { inRoot } = await importRunes<typeof import("../../testing/root.svelte.ts")>(
    import.meta.resolve("../../testing/root.svelte.ts"),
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
export const fakeServer = (
    routes: Record<string, Route>,
): { fetch: typeof globalThis.fetch; seen: Call[] } => {
    const seen: Call[] = [];
    const fetch = async (input: URL | string | Request, init?: RequestInit): Promise<Response> => {
        init?.signal?.throwIfAborted();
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
    readonly outbox: InstanceType<typeof Outbox>;
    /** What the current account's store holds. */
    readonly entities: Store;
    readonly session: InstanceType<typeof Session>;
    /** The new statuses the outbox reported. */
    readonly posted: { status: Status; accountId: string }[];
    /** How many drafts the account had left as each of `posted` was reported. */
    readonly left: number[];
    /** The targets the outbox opened the composer on. */
    readonly opened: ComposerTarget[];
    /** What the composer set the editor's text to. */
    readonly texts: string[];
    /** How many times the composer handed a draft off. */
    sent(): number;
    /** Calls `post` and waits for what the outbox sends to settle. */
    post(): Promise<void>;
    /** Waits for what the outbox sends to settle. */
    settled(): Promise<void>;
    /** The messages shown, oldest first. */
    messages(): string[];
    /** Presses the button of the oldest message, and waits for what it starts. */
    retry(): Promise<void>;
};

/** A composer signed in as `current`. */
export const composer = async (options: SetupOptions = {}): Promise<TestComposer> => {
    const { accounts = [alice], target, routes = {}, store = memoryStore() } = options;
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
    const toasts = new Toasts();
    const entities = new Store();
    const posted: { status: Status; accountId: string }[] = [];
    const left: number[] = [];
    const opened: ComposerTarget[] = [];
    const texts: string[] = [];
    const tries: Promise<unknown>[] = [];
    let sent = 0;
    let outbox!: InstanceType<typeof Outbox>;
    const dispose = inRoot(() => {
        outbox = new Outbox({
            currentId: () => session.currentId,
            accounts: () => session.accounts,
            toasts,
            onPosted: (status, accountId) => {
                posted.push({ status, accountId });
                left.push(listDrafts(store, accountId).length);
            },
            open: (next) => opened.push(next),
            announce: () => {},
        });
    });
    const state = new ComposerState({
        app: {
            session,
            instance: undefined,
            client: createClient("https://social.example", { token, fetch: server.fetch }),
            toasts,
            store: new StoreState(entities),
            outbox: {
                send: (post, run) =>
                    outbox.send(post, () => {
                        const trying = run();
                        tries.push(trying.catch(() => {}));

                        return trying;
                    }),
                revise: (id, changes) => outbox.revise(id, changes),
                holds: (id) => outbox.holds(id),
            },
        },
        target: target && (() => target),
        setText: (text) => texts.push(text),
        onSent: () => sent++,
        store,
    });
    const settled = async (): Promise<void> => {
        await Promise.all(tries);
        await settle();
    };

    return {
        state,
        store,
        seen: server.seen,
        outbox,
        entities,
        session,
        posted,
        left,
        opened,
        texts,
        sent: () => sent,
        post: async (): Promise<void> => {
            state.post();
            await settled();
        },
        settled,
        messages: () => toasts.items.map(({ message }) => message),
        retry: async (): Promise<void> => {
            toasts.press(toasts.items[0].id);
            await settle();
        },
        [Symbol.dispose]: (): void => {
            state.destroy();
            // Info toasts time out, which would leave a timer behind.
            for (const { id } of toasts.items) toasts.dismiss(id);
            dispose();
        },
    };
};

/** An image file of `bytes` bytes. */
export const png = (name = "a.png", bytes = 1): File =>
    new File([new Uint8Array(bytes)], name, { type: "image/png" });

/** The time `minutes` from now, as ISO 8601. */
export const minutesAhead = (minutes: number): string =>
    new Date(Date.now() + minutes * 60_000).toISOString();
