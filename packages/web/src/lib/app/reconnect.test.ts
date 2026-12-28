import { assertEquals } from "@std/assert";
import type { Instance } from "../api/mod.ts";
import { credentialAccount } from "../api/testing.ts";
import type { ConnectionState } from "../live/live.svelte.ts";
import { settle } from "../live/testing.ts";
import { addAccount } from "../session/accounts.ts";
import { testContext } from "../session/testing.ts";
import { importRunes } from "../testing/runes.ts";

const { Reconnect } = await importRunes<typeof import("./reconnect.svelte.ts")>(
    import.meta.resolve("./reconnect.svelte.ts"),
);
const { InstanceState } = await importRunes<typeof import("./instance.svelte.ts")>(
    import.meta.resolve("./instance.svelte.ts"),
);
const { Session } = await importRunes<typeof import("../session/state.svelte.ts")>(
    import.meta.resolve("../session/state.svelte.ts"),
);
const { Cell, inRoot, observe } = await importRunes<typeof import("../testing/root.svelte.ts")>(
    import.meta.resolve("../testing/root.svelte.ts"),
);

const account = credentialAccount({ id: "1", acct: "alice" });
const saved = {} as unknown as Instance;

/** What `seen` changed through, as an effect also runs when its value stays. */
const changes = (seen: readonly boolean[]): boolean[] =>
    seen.filter((value, i) => value !== seen[i - 1]);

/** A launch of a stored account on an instance that can be `down`, with what was saved if `seeded`. */
const launch = (options: { down?: boolean; seeded?: boolean } = {}) => {
    const { down = false, seeded = true } = options;
    const server = {
        down,
        status: 200,
        /** Makes the instance wait to answer. */
        held: undefined as Promise<void> | undefined,
        checks: 0,
        loads: 0,
        wakes: 0,
    };
    /** What the connection toast was told, in order. */
    const told: string[] = [];
    const context = testContext({
        "GET /api/v1/accounts/verify_credentials": () => {
            server.checks++;

            if (server.down) return { status: 500 };

            return server.status === 200 ? { body: account } : { status: server.status };
        },
    });
    addAccount(context, { id: "1", acct: "alice", token: "token-a" });

    const session = new Session(context, () => {});
    const instance = new InstanceState(async () => {
        server.loads++;
        await server.held;
        if (server.down) throw new Error("down");

        return saved;
    });
    const live = new Cell<ConnectionState>("connecting");
    const events = new EventTarget();
    let reconnect!: InstanceType<typeof Reconnect>;
    const dispose = inRoot(() => {
        reconnect = new Reconnect({
            session,
            instance,
            live: () => live.value,
            wake: () => void server.wakes++,
            toasts: {
                unreached: () => void told.push("unreached"),
                reached: () => void told.push("reached"),
            },
            ping: () => server.down ? Promise.reject(new TypeError("down")) : Promise.resolve(),
            events,
        });
    });
    if (seeded) instance.seed(saved);

    return {
        server,
        told,
        session,
        instance,
        live,
        reconnect,
        online: () => events.dispatchEvent(new Event("online")),
        start: async () => {
            await Promise.all([session.start(seeded ? account : undefined), instance.load()]);
            await settle();
        },
        [Symbol.dispose]: dispose,
    };
};

Deno.test("a healthy launch is never unreachable, and nothing is checked twice", async () => {
    using app = launch();
    const unreachable = observe(() => app.reconnect.unreachable);
    await settle();

    await app.start();
    app.live.value = "open";
    app.online();
    await settle();

    assertEquals(changes(unreachable.seen), [false]);
    assertEquals([app.server.checks, app.server.loads], [1, 1]);
    unreachable.stop();
});

Deno.test("a failed check is unreachable through a retry, until both are confirmed", async () => {
    using app = launch({ down: true });
    await app.start();
    const unreachable = observe(() => app.reconnect.unreachable);
    await settle();

    const failing = app.reconnect.retry();
    await settle();
    await failing;
    await settle();
    const during = changes(unreachable.seen);
    app.server.down = false;
    await app.reconnect.retry();
    await settle();

    assertEquals(during, [true]);
    assertEquals(changes(unreachable.seen), [true, false]);
    assertEquals([app.session.confirmed, app.instance.confirmed], [true, true]);
    unreachable.stop();
});

Deno.test("a retry of only the account stays unreachable while it runs", async () => {
    using app = launch({ down: true });
    await app.start();
    app.server.down = false;
    await app.instance.load();
    app.server.down = true;
    const unreachable = observe(() => app.reconnect.unreachable);
    await settle();

    await app.reconnect.retry();
    await settle();

    assertEquals(app.instance.unreached, false);
    assertEquals(changes(unreachable.seen), [true]);
    unreachable.stop();
});

Deno.test("a retry is unreachable until the instance answers too", async () => {
    using app = launch({ down: true });
    await app.start();
    app.server.down = false;
    const { promise: held, resolve: answer } = Promise.withResolvers<void>();
    app.server.held = held;

    const retried = app.reconnect.retry();
    await settle();
    const before = [app.session.confirmed, app.reconnect.unreachable];
    answer();
    await retried;

    assertEquals(before, [true, true]);
    assertEquals(app.reconnect.unreachable, false);
});

Deno.test("the live connection is woken once a retry gets through, not when it fails", async () => {
    using app = launch({ down: true });
    await app.start();

    await app.reconnect.retry();
    const failed = app.server.wakes;
    app.server.down = false;
    await app.reconnect.retry();

    assertEquals([failed, app.server.wakes], [0, 1]);
});

Deno.test("a saved instance with no account shows its error instead", async () => {
    using app = launch({ down: true });

    await app.instance.load();

    assertEquals(app.session.account, undefined);
    assertEquals(app.reconnect.unreachable, false);
    assertEquals(app.instance.error, "Couldn't load the server's details.");
});

Deno.test("a failed instance isn't unreachable once the account is confirmed", async () => {
    using app = launch({ down: true });
    app.server.down = false;
    await app.session.start(account);
    app.server.down = true;

    await app.instance.load();

    assertEquals(app.reconnect.unreachable, false);
    assertEquals(app.instance.unreached, true);
});

Deno.test("a check the server answers with a refusal shows its error instead", async () => {
    using app = launch();
    app.server.status = 403;

    await app.start();

    assertEquals(app.reconnect.unreachable, false);
    assertEquals(app.session.error?.includes("403"), true);
    assertEquals([app.session.account?.id, app.session.confirmed], ["1", false]);
});

Deno.test("a refusal still shows its error when the instance can't be reached", async () => {
    using app = launch();
    app.server.status = 403;
    await app.start();
    app.server.down = true;

    await app.instance.load();

    assertEquals([app.instance.unreached, app.reconnect.unreachable], [true, false]);
});

Deno.test("a refused check that runs again when back online is never unreachable", async () => {
    using app = launch();
    app.server.status = 403;
    await app.start();
    const { checks } = app.server;
    const unreachable = observe(() => app.reconnect.unreachable);
    await settle();

    app.online();
    await settle();

    assertEquals(app.server.checks > checks, true);
    assertEquals(changes(unreachable.seen), [false]);
    unreachable.stop();
});

Deno.test("Retry is busy while it runs, and a second call joins it", async () => {
    using app = launch({ down: true });
    await app.start();
    const { checks, loads } = app.server;

    const first = app.reconnect.retry();
    const busy = app.reconnect.busy;
    const second = app.reconnect.retry();
    const answered = await Promise.all([first, second]);

    assertEquals([busy, app.reconnect.busy], [true, false]);
    assertEquals(answered, [false, false]);
    assertEquals([app.server.checks - checks, app.server.loads - loads], [3, 1]);
});

Deno.test("only what isn't confirmed is checked again", async () => {
    using app = launch({ down: true });
    app.server.down = false;
    await app.session.start(account);
    app.server.down = true;
    await app.instance.load();

    await app.reconnect.retry();

    assertEquals([app.server.checks, app.server.loads], [1, 2]);
});

for (const [name, reconnected] of [["the live connection opens", "live"], ["online", "online"]]) {
    Deno.test(`failed checks run again when ${name}`, async () => {
        using app = launch({ down: true });
        await app.start();
        app.server.down = false;

        if (reconnected === "live") app.live.value = "open";
        else app.online();
        await settle();

        assertEquals([app.session.confirmed, app.instance.confirmed], [true, true]);
        assertEquals(app.reconnect.unreachable, false);
    });
}

Deno.test("a session's error isn't retried once nobody is signed in", async () => {
    using app = launch({ seeded: false });
    await app.instance.load();
    app.session.error = "It isn't revoked";
    const busy = observe(() => app.reconnect.busy);
    await settle();

    app.online();
    await settle();

    assertEquals(app.session.signedIn, false);
    assertEquals(changes(busy.seen), [false]);
    busy.stop();
});

Deno.test("a retry that fails doesn't run again by itself", async () => {
    using app = launch({ down: true });
    await app.start();
    const { checks, loads } = app.server;

    app.live.value = "open";
    await settle();
    await settle();

    assertEquals([app.server.checks - checks, app.server.loads - loads], [3, 1]);
    assertEquals(app.told, ["unreached"]);
});

for (const [name, reconnected] of [["the live connection opens", "live"], ["online", "online"]]) {
    Deno.test(`a check that fails after ${name} runs once more when it ends`, async () => {
        using app = launch({ down: true });
        await app.instance.load();

        const started = app.session.start(account);
        if (reconnected === "live") app.live.value = "open";
        else app.online();
        await Promise.resolve();
        const busy = app.reconnect.busy;
        await started;
        await settle();
        await settle();

        assertEquals([busy, app.reconnect.busy], [false, false]);
        assertEquals([app.server.checks, app.server.loads], [6, 2]);
    });
}

Deno.test("with nothing saved the errors stay as they are, and clear when back online", async () => {
    using app = launch({ down: true, seeded: false });
    await app.start();
    const before = [app.reconnect.unreachable, app.session.error !== undefined];
    app.server.down = false;

    app.online();
    await settle();

    assertEquals(before, [false, true]);
    assertEquals([app.session.error, app.instance.error], [undefined, undefined]);
    assertEquals([app.session.confirmed, app.instance.confirmed], [true, true]);
});

Deno.test("checks that fail again don't say again that the server is out of reach", async () => {
    using app = launch({ seeded: false });
    await app.instance.load();
    app.server.down = true;
    // With no saved account, only the check's own flag says so, and a new check clears it.
    await app.session.start();
    await settle();

    await app.reconnect.retry();
    await settle();
    const down = [...app.told];
    app.server.down = false;
    const answered = await app.reconnect.retry();
    await settle();

    assertEquals(down, ["unreached"]);
    assertEquals([answered, app.told], [true, ["unreached", "reached"]]);
});

Deno.test("a refusal is an answer, so the server is back", async () => {
    using app = launch({ down: true });
    await app.start();
    app.server.down = false;
    app.server.status = 403;

    const answered = await app.reconnect.retry();
    await settle();

    assertEquals([answered, app.session.confirmed], [true, false]);
    assertEquals(app.told, ["unreached", "reached"]);
});

Deno.test("the server is back each time the live connection opens after it was down", async () => {
    using app = launch();
    await app.start();

    for (const state of ["open", "open", "reconnecting", "open"] as const) {
        app.live.value = state;
        await settle();
    }

    assertEquals(app.told, ["reached", "reached"]);
});

Deno.test("going online with nothing to check says the server is back only once it answers", async () => {
    using app = launch();
    await app.start();
    app.server.down = true;

    app.online();
    await settle();
    const down = [...app.told];
    app.server.down = false;
    app.online();
    await settle();

    assertEquals([down, app.told], [[], ["reached"]]);
});
