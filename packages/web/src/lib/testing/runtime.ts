/**
 * What the tests of the runtime share: a session and runtime on a fake instance.
 * @module
 */
import { createClient, type Instance, type Notification, type Status } from "../api/mod.ts";
import { credentialAccount, groupResults, notification } from "../api/testing.ts";
import type { SavedHome } from "../app/launch.ts";
import type { LiveAccount } from "../live/account.ts";
import type { LiveContext } from "../live/live.ts";
import { FakeStream } from "../live/testing.ts";
import { addAccount, type StoredAccount, switchTo } from "../session/accounts.ts";
import { testContext } from "../session/testing.ts";
import { StatusActions } from "../store/actions.ts";
import { PollActions } from "../store/poll-actions.ts";
import { ReactionActions } from "../store/reaction-actions.ts";
import { RelationshipActions } from "../store/relationship-actions.ts";
import { storeWithLookup } from "../store/lookup.ts";
import { importRunes } from "./runes.ts";

const { Runtime } = await importRunes<typeof import("../app/runtime.svelte.ts")>(
    import.meta.resolve("../app/runtime.svelte.ts"),
);
const { Session } = await importRunes<typeof import("../session/state.svelte.ts")>(
    import.meta.resolve("../session/state.svelte.ts"),
);
const { StoreState } = await importRunes<typeof import("../store/state.svelte.ts")>(
    import.meta.resolve("../store/state.svelte.ts"),
);
const { LiveState } = await importRunes<typeof import("../live/state.svelte.ts")>(
    import.meta.resolve("../live/state.svelte.ts"),
);
const { Cell, inRoot } = await importRunes<typeof import("./root.svelte.ts")>(
    import.meta.resolve("./root.svelte.ts"),
);

export const origin = "https://social.example";
export const alice: StoredAccount = { id: "1", acct: "alice", token: "token-a" };
export const bob: StoredAccount = { id: "2", acct: "bob", token: "token-b" };
export const carol: StoredAccount = { id: "3", acct: "carol", token: "token-c" };
export const followRequests = 4;
export const streaming = "wss://social.example/streaming";

const source = credentialAccount().source;
if (source === undefined) throw new Error("The credential account has no source");

/** An instance that has only the part the runtime reads. */
export const instanceOf = (url: string): Instance =>
    ({ configuration: { urls: { streaming: url } } }) as unknown as Instance;

/** What an account's start was given, and what it started. */
type Started = {
    readonly token: string;
    readonly url: string | undefined;
    readonly store: InstanceType<typeof StoreState>;
    readonly stream: FakeStream;
    readonly onNotification: (notification: Notification) => void;
    readonly onOpen: () => void;
    readonly onLookupError: (error: unknown) => void;
    readonly delay: LiveContext["delay"];
};

type World = Disposable & {
    readonly session: InstanceType<typeof Session>;
    readonly runtime: InstanceType<typeof Runtime>;
    readonly instance: InstanceType<typeof Cell<Instance>>;
    /** What started and stopped, in order, like `start token-a`. */
    readonly log: string[];
    readonly started: Started[];
    readonly context: ReturnType<typeof testContext>;
    /** The paths the accounts' clients asked for. */
    readonly requested: string[];
    readonly lookupErrors: unknown[];
    /** Whether the instance fails every check, and every request for home. */
    readonly checks: { fail: boolean; failHome: boolean };
    /** Makes the next `verify_credentials` requests wait, one gate each, until it is opened. */
    readonly hold: (count: number) => (() => void)[];
    /** Ends the effect, as the layout going away does. */
    readonly dispose: () => void;
};

type Options = {
    readonly stored?: readonly StoredAccount[];
    readonly current?: string;
    /** Makes the instance fail every check. */
    readonly failChecks?: boolean;
    /** The instance's streaming URL, from the start. */
    readonly url?: string;
    readonly delay?: LiveContext["delay"];
    /** `RuntimeOptions.savedHome`. */
    readonly savedHome?: (accountId: string) => SavedHome | undefined;
    /** What the home timeline answers. */
    readonly home?: readonly Status[];
    /** Makes the home timeline wait to answer. */
    readonly homeHeld?: Promise<void>;
};

/** A runtime on a session of `stored`, with starters that record what they start and stop. */
export const world = (options: Options = {}): World => {
    const { stored = [alice], current = stored[0]?.id, failChecks = false, url, delay } = options;
    const { savedHome, home = [], homeHeld } = options;
    const log: string[] = [];
    const started: Started[] = [];
    const requested: string[] = [];
    const lookupErrors: unknown[] = [];
    const gates: Promise<void>[] = [];
    const checks = { fail: failChecks, failHome: false };

    const fetch = async (input: URL | string | Request, init?: RequestInit): Promise<Response> => {
        const { pathname } = new URL(input instanceof Request ? input.url : input);
        const headers = new Headers(init?.headers);

        if (pathname === "/api/v1/accounts/verify_credentials") {
            await gates.shift();
            if (checks.fail) return Response.json({ error: "down" }, { status: 500 });

            const account = [alice, bob, carol].find(({ token }) =>
                headers.get("authorization")?.endsWith(token)
            );

            return account === undefined
                ? Response.json({ error: "no" }, { status: 401 })
                : Response.json(credentialAccount({
                    id: account.id,
                    acct: account.acct,
                    source: { ...source, follow_requests_count: followRequests },
                }));
        }

        if (pathname === "/oauth/revoke") return Response.json({});

        requested.push(pathname);
        if (pathname === "/api/v1/timelines/home") {
            await homeHeld;
            if (checks.failHome) return Response.json({ error: "down" }, { status: 500 });

            return Response.json(home);
        }
        // The server has none of the statuses asked for by id.
        if (pathname === "/api/v1/statuses") return Response.json([]);
        if (pathname === "/api/v1/markers") return Response.json({});
        if (pathname === "/api/v1/notifications/unread_count") return Response.json({ count: 2 });

        throw new Error(`Unexpected request: ${pathname}`);
    };

    const context = { ...testContext(), fetch };
    for (const account of stored) addAccount(context, account);
    if (current !== undefined) switchTo(context, current);

    const startAccount = (
        _origin: string,
        token: string,
        streamingUrl: string | undefined,
        onNotification: (notification: Notification) => void,
        onOpen: () => void,
        onLookupError: (error: unknown) => void,
        delay?: LiveContext["delay"],
    ): LiveAccount => {
        const client = createClient(origin, { token, fetch });
        const { store: plain, lookup } = storeWithLookup(client.statuses, onLookupError);
        const store = new StoreState(plain);
        const stream = new FakeStream();
        const live = new LiveState({
            store: store.store,
            connect: () => Promise.resolve(stream),
            onNotification,
            onOpen,
        });
        live.live.start();
        store.store.feed("home", async (query) => (await client.timelines.home(query)).items);
        log.push(`start ${token}`);
        started.push({
            token,
            url: streamingUrl,
            store,
            stream,
            onNotification,
            onOpen,
            onLookupError,
            delay,
        });

        return {
            client,
            store,
            live,
            notifications: store.store.groupFeed(
                "notifications",
                () => Promise.resolve(groupResults()),
            ),
            actions: new StatusActions(store.store, client.statuses),
            polls: new PollActions(store.store, client.polls),
            reactions: new ReactionActions(store.store, client.statuses),
            relationships: new RelationshipActions(store.store, client.accounts),
            lookup,
            stop: () => log.push(`stop ${token}`),
        };
    };

    const startGuest = (_origin: string, onLookupError: (error: unknown) => void) => {
        const client = createClient(origin, { fetch });
        const { store, lookup } = storeWithLookup(client.statuses, onLookupError);
        log.push("start guest");

        return { client, store: new StoreState(store), lookup };
    };

    const session = new Session(context, () => {});
    const instance = new Cell<Instance>(url === undefined ? undefined : instanceOf(url));
    let runtime!: InstanceType<typeof Runtime>;
    const dispose = inRoot(() => {
        runtime = new Runtime({
            origin,
            session,
            instance: () => instance.value,
            onLookupError: (error) => lookupErrors.push(error),
            startAccount,
            startGuest,
            delay,
            savedHome,
        });
    });

    return {
        session,
        runtime,
        instance,
        log,
        started,
        context,
        requested,
        lookupErrors,
        checks,
        hold: (count) =>
            Array.from({ length: count }, () => {
                const { promise, resolve } = Promise.withResolvers<void>();
                gates.push(promise);

                return resolve;
            }),
        dispose,
        [Symbol.dispose]: dispose,
    };
};

/** A notification of a request to follow. */
export const request = (): Notification => notification({ type: "follow_request" });
