import { assertEquals, assertStrictEquals } from "@std/assert";
import { createClient, type Instance, type Notification } from "../api/mod.ts";
import { credentialAccount, groupResults, notification } from "../api/testing.ts";
import type { LiveAccount } from "../live/account.ts";
import type { LiveContext } from "../live/live.ts";
import { FakeStream, settle } from "../live/testing.ts";
import { addAccount, type StoredAccount, switchTo } from "../session/accounts.ts";
import { testContext } from "../session/testing.ts";
import { StatusActions } from "../store/actions.ts";
import { RelationshipActions } from "../store/relationship-actions.ts";
import { StatusLookup } from "../store/lookup.ts";
import { Store } from "../store/store.ts";
import { importRunes } from "../testing/runes.ts";

const { Runtime } = await importRunes<typeof import("./runtime.svelte.ts")>(
    import.meta.resolve("./runtime.svelte.ts"),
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
const { Cell, inRoot } = await importRunes<typeof import("../testing/root.svelte.ts")>(
    import.meta.resolve("../testing/root.svelte.ts"),
);

const origin = "https://social.example";
const alice: StoredAccount = { id: "1", acct: "alice", token: "token-a" };
const bob: StoredAccount = { id: "2", acct: "bob", token: "token-b" };
const carol: StoredAccount = { id: "3", acct: "carol", token: "token-c" };
const followRequests = 4;
const streaming = "wss://social.example/streaming";

const source = credentialAccount().source;
if (source === undefined) throw new Error("The credential account has no source");

/** An instance that has only the part the runtime reads. */
const instanceOf = (url: string): Instance =>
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
    /** Whether the instance fails every check. */
    readonly checks: { fail: boolean };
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
};

/** A runtime on a session of `stored`, with starters that record what they start and stop. */
const world = (options: Options = {}): World => {
    const { stored = [alice], current = stored[0]?.id, failChecks = false, url, delay } = options;
    const log: string[] = [];
    const started: Started[] = [];
    const requested: string[] = [];
    const lookupErrors: unknown[] = [];
    const gates: Promise<void>[] = [];
    const checks = { fail: failChecks };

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
        const store = new StoreState(new Store());
        const stream = new FakeStream();
        const live = new LiveState({
            store: store.store,
            connect: () => Promise.resolve(stream),
            onNotification,
            onOpen,
        });
        live.live.start();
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
            relationships: new RelationshipActions(store.store, client.accounts),
            lookup: new StatusLookup(
                store.store,
                (ids) => client.statuses.getMany(ids),
                onLookupError,
            ),
            stop: () => log.push(`stop ${token}`),
        };
    };

    const startGuest = (_origin: string, onLookupError: (error: unknown) => void) => {
        const client = createClient(origin, { fetch });
        const store = new StoreState(new Store());
        log.push("start guest");

        return {
            client,
            store,
            lookup: new StatusLookup(
                store.store,
                (ids) => client.statuses.getMany(ids),
                onLookupError,
            ),
        };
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
const request = (): Notification => notification({ type: "follow_request" });

Deno.test("nothing runs while the first check is going", async () => {
    using app = world();

    await settle();

    assertEquals(app.runtime.current, undefined);
    assertEquals(app.log, []);
});

Deno.test("a signed-out visitor gets a guest, with no connection, actions or notifications", async () => {
    using app = world({ stored: [] });

    await app.session.start();
    await settle();

    const current = app.runtime.current;
    assertEquals(app.log, ["start guest"]);
    assertEquals(current?.client !== undefined && current.store !== undefined, true);
    assertEquals(current?.lookup !== undefined, true);
    assertEquals(
        [current?.live, current?.actions, current?.notifications],
        [undefined, undefined, undefined],
    );
});

Deno.test("an account that is checked runs with its token, streaming URL and follow requests", async () => {
    using app = world({ url: streaming });

    await app.session.start();
    await settle();

    const current = app.runtime.current;
    assertEquals(app.log, ["start token-a"]);
    assertEquals(app.started[0]?.url, streaming);
    assertEquals(current?.notifications?.requests.count, followRequests);
    assertEquals(current?.live !== undefined && current.actions !== undefined, true);
    assertStrictEquals(current?.store, app.started[0]?.store);
    assertEquals(app.requested.includes("/api/v1/markers"), true);
});

Deno.test("an account's connection is given what holds live posts back", async () => {
    const delay = () => undefined;
    using app = world({ delay });

    await app.session.start();
    await settle();

    assertStrictEquals(app.started[0]?.delay, delay);
});

Deno.test("an account whose instance hasn't loaded runs without a streaming URL", async () => {
    using app = world();

    await app.session.start();
    await settle();

    assertEquals(app.started[0]?.url, undefined);
});

Deno.test("the instance loading later doesn't restart the account", async () => {
    using app = world();
    await app.session.start();
    await settle();
    const before = app.runtime.current;

    app.instance.value = instanceOf(streaming);
    await settle();

    assertEquals(app.log, ["start token-a"]);
    assertStrictEquals(app.runtime.current, before);
});

Deno.test("checking the same account again doesn't restart it", async () => {
    using app = world();
    await app.session.start();
    await settle();
    const checked = app.session.account;

    await app.session.retry();
    await settle();

    assertEquals(app.session.account !== checked, true);
    assertEquals(app.log, ["start token-a"]);
});

Deno.test("a failed check of the running account leaves it running", async () => {
    using app = world();
    await app.session.start();
    await settle();
    const before = app.runtime.current;

    app.checks.fail = true;
    await app.session.retry();
    await settle();

    assertEquals(app.session.error !== undefined, true);
    assertEquals(app.log, ["start token-a"]);
    assertStrictEquals(app.runtime.current, before);
});

Deno.test("an account that signs in again restarts with its new token", async () => {
    using app = world();
    await app.session.start();
    await settle();

    addAccount(app.context, { ...alice, token: "new-token-a" });
    await app.session.retry();
    await settle();

    assertEquals(app.log, ["start token-a", "stop token-a", "start new-token-a"]);
});

Deno.test("an account that signs in takes over from the guest", async () => {
    using app = world({ stored: [] });
    await app.session.start();
    await settle();

    addAccount(app.context, alice);
    await app.session.retry();
    await settle();

    assertEquals(app.log, ["start guest", "start token-a"]);
    assertStrictEquals(app.runtime.current?.store, app.started[0]?.store);
});

Deno.test("adding or removing another account doesn't restart the running one", async () => {
    using app = world({ stored: [alice, bob], current: alice.id });
    await app.session.start();
    await settle();

    addAccount(app.context, carol);
    switchTo(app.context, alice.id);
    await app.session.retry();
    await settle();
    await app.session.logout(bob.id);
    await settle();

    assertEquals(app.session.accounts.map(({ id }) => id), [alice.id, carol.id]);
    assertEquals(app.log, ["start token-a"]);
});

Deno.test("switching stops the old account before the new one runs", async () => {
    using app = world({ stored: [alice, bob] });
    await app.session.start();
    await settle();

    await app.session.switchTo(bob.id);
    await settle();

    assertEquals(app.log, ["start token-a", "stop token-a", "start token-b"]);
    assertStrictEquals(app.runtime.current?.store, app.started[1]?.store);
});

Deno.test("signing out of the last account stops it and starts a guest", async () => {
    using app = world();
    await app.session.start();
    await settle();

    await app.session.logout(alice.id);
    await settle();

    assertEquals(app.log, ["start token-a", "stop token-a", "start guest"]);
    assertEquals(app.runtime.current?.notifications, undefined);
});

Deno.test("a stored account whose check failed runs nothing", async () => {
    using app = world({ failChecks: true });

    await app.session.start();
    await settle();

    assertEquals([app.session.signedIn, app.session.account], [true, undefined]);
    assertEquals(app.log, []);
    assertEquals(app.runtime.current, undefined);
});

Deno.test("while the account checked isn't the one stored, nothing runs", async () => {
    using app = world({ stored: [alice, bob, carol] });
    await app.session.start();
    await settle();
    const [releaseOlder, releaseNewer] = app.hold(2);

    // The newer switch is stored first, so the older one ends with the account still alice's.
    const older = app.session.switchTo(bob.id);
    const newer = app.session.switchTo(carol.id);
    await settle();
    releaseOlder?.();
    await older;
    await settle();

    assertEquals([app.session.account?.id, app.session.currentId], [alice.id, carol.id]);
    assertEquals(app.log, ["start token-a", "stop token-a"]);
    assertEquals(app.runtime.current, undefined);

    releaseNewer?.();
    await newer;
    await settle();

    assertEquals(app.log, ["start token-a", "stop token-a", "start token-c"]);
    assertEquals(app.session.account?.id, carol.id);
});

Deno.test("a live notification and a new connection reach the account's notifications", async () => {
    using app = world();
    await app.session.start();
    await settle();
    const unreadRequests = () =>
        app.requested.filter((path) => path.endsWith("/unread_count")).length;
    const before = unreadRequests();

    app.started[0]?.onNotification(request());
    await settle();

    assertEquals(app.runtime.current?.notifications?.requests.count, followRequests + 1);
    assertEquals(unreadRequests(), before + 1);

    app.started[0]?.onOpen();
    await settle();

    assertEquals(unreadRequests(), before + 2);
});

Deno.test("the mentions follow the user stream until the account stops", async () => {
    using app = world();
    await app.session.start();
    await settle();
    const stream = app.started[0]?.stream;

    assertEquals(stream?.sent, ["subscribe user"]);

    app.dispose();

    assertEquals(stream?.sent, ["subscribe user", "unsubscribe user"]);
});

Deno.test("an account that has stopped no longer reaches its notifications", async () => {
    using app = world({ stored: [alice, bob] });
    await app.session.start();
    await settle();
    const notifications = app.runtime.current?.notifications;
    await app.session.switchTo(bob.id);
    await settle();
    const before = app.requested.length;

    app.started[0]?.onNotification(request());
    app.started[0]?.onOpen();
    await settle();

    assertEquals(notifications?.requests.count, followRequests);
    assertEquals(app.requested.length, before);
    assertEquals(app.runtime.current?.notifications?.requests.count, followRequests);
});

Deno.test("ending the effect stops the account", async () => {
    using app = world();
    await app.session.start();
    await settle();

    app.dispose();

    assertEquals(app.log, ["start token-a", "stop token-a"]);
});

Deno.test("a failed lookup is reported to the layout", async () => {
    using app = world();
    await app.session.start();
    await settle();
    const error = new Error("down");

    app.started[0]?.onLookupError(error);

    assertEquals(app.lookupErrors, [error]);
});
