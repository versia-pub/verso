import { assertEquals } from "@std/assert";
import { FakeTime } from "@std/testing/time";
import type { CredentialAccount, Instance, Status } from "../api/mod.ts";
import { credentialAccount, status } from "../api/testing.ts";
import { importRunes } from "../testing/runes.ts";
import { Store } from "../store/store.ts";
import type { LaunchStore } from "./launch-store.ts";
import type { LaunchRecord } from "./launch.ts";

const { LaunchSaver } = await importRunes<typeof import("./launch-saver.svelte.ts")>(
    import.meta.resolve("./launch-saver.svelte.ts"),
);
const { StoreState } = await importRunes<typeof import("../store/state.svelte.ts")>(
    import.meta.resolve("../store/state.svelte.ts"),
);
const { Cell, inRoot } = await importRunes<typeof import("../testing/root.svelte.ts")>(
    import.meta.resolve("../testing/root.svelte.ts"),
);

const account = credentialAccount({ id: "1" });
const instance = { title: "Social" } as unknown as Instance;

type SessionNow = {
    readonly account: CredentialAccount | undefined;
    readonly confirmed: boolean;
    readonly currentId: string | undefined;
    readonly loading: boolean;
};

const checked: SessionNow = { account, confirmed: true, currentId: "1", loading: false };

type Options = {
    readonly session?: Partial<SessionNow>;
    readonly instance?: { current?: Instance; confirmed: boolean };
    /** The newest page of home, or `undefined` for a store with no home feed. */
    readonly home?: readonly Status[];
    /** Whether that page is loaded before the saver starts. */
    readonly load?: boolean;
};

/** A saver on a home feed, with a record store that lists what was done to it. */
const saving = async (options: Options = {}) => {
    const { home = [status({ id: "1" })], load = true } = options;
    const time = new FakeTime();
    /** Lets `ms` go by, and what that started finish. */
    const pass = async (ms: number): Promise<void> => {
        await time.tickAsync(ms);
        await time.runMicrotasks();
    };
    const server = { page: home, fail: false, asked: 0 };
    const store = new StoreState(new Store());
    const feed = () =>
        store.feed("home", () => {
            server.asked++;

            return server.fail ? Promise.reject(new Error("down")) : Promise.resolve(server.page);
        });
    if (options.home !== undefined || load) feed();
    if (load) await feed().loadNewest();

    const session = new Cell<SessionNow>({ ...checked, ...options.session });
    const served = new Cell(options.instance ?? { current: instance, confirmed: true });
    const writes: (LaunchRecord | "deleted")[] = [];
    const stored = { id: "1" as string | undefined, held: undefined as unknown };
    const gates: Promise<void>[] = [];
    const records: LaunchStore = {
        get: () => Promise.resolve(stored.held),
        set: async (value) => {
            await gates.shift();
            writes.push(value as LaunchRecord);
            stored.held = value;
        },
        delete: () => {
            writes.push("deleted");
            stored.held = undefined;

            return Promise.resolve();
        },
    };
    const dispose = inRoot(() => {
        new LaunchSaver({
            store: records,
            version: "1.0.0",
            session: {
                get account() {
                    return session.value?.account;
                },
                get confirmed() {
                    return session.value?.confirmed ?? false;
                },
                get currentId() {
                    return session.value?.currentId;
                },
                get loading() {
                    return session.value?.loading ?? true;
                },
            },
            instance: {
                get current() {
                    return served.value?.current;
                },
                get confirmed() {
                    return served.value?.confirmed ?? false;
                },
            },
            accountStore: () => store,
            storedId: () => stored.id,
        });
    });
    await pass(0);

    return {
        pass,
        server,
        store,
        feed,
        writes,
        stored,
        /** The ids of the home statuses of each write. */
        saved: () =>
            writes.map((write) => write === "deleted" ? write : write.home.map(({ id }) => id)),
        change: async (next: Partial<SessionNow>) => {
            session.value = { ...checked, ...session.value, ...next };
            await pass(0);
        },
        /** Makes the next write fail. */
        failNext: () => {
            const failed = Promise.reject(new Error("full"));
            // Handled once the write waits for it.
            failed.catch(() => undefined);
            gates.push(failed);
        },
        /** Makes the next write wait until the returned function is called. */
        hold: () => {
            const { promise, resolve } = Promise.withResolvers<void>();
            gates.push(promise);

            return resolve;
        },
        [Symbol.dispose]: () => {
            dispose();
            time.restore();
        },
    };
};

Deno.test("what the server confirmed is saved 2 s later", async () => {
    using app = await saving();

    await app.pass(1999);
    const early = app.writes.length;
    await app.pass(1);

    assertEquals(early, 0);
    assertEquals(app.writes, [
        { version: "1.0.0", account, instance, home: [status({ id: "1" })], parents: [] },
    ]);
});

const savedParents = (writes: readonly (LaunchRecord | "deleted")[]) =>
    writes.map((write) => write === "deleted" ? write : write.parents.map(({ id }) => id));

Deno.test("the parents the store has are saved, once each, and unknown ones aren't", async () => {
    const reply = (id: string, parent: string) => status({ id, in_reply_to_id: parent });
    using app = await saving({ home: [reply("4", "1"), reply("3", "1"), reply("2", "9")] });
    app.store.store.addStatus(status({ id: "1" }));

    await app.pass(2000);

    assertEquals(savedParents(app.writes), [["1"]]);
});

Deno.test("a parent that arrives later is saved", async () => {
    using app = await saving({ home: [status({ id: "2", in_reply_to_id: "1" })] });
    await app.pass(2000);

    app.store.store.addStatus(status({ id: "1" }));
    await app.pass(2000);

    assertEquals(savedParents(app.writes), [[], ["1"]]);
});

Deno.test("the newest 20 statuses are saved, with what is incoming first", async () => {
    const page = Array.from({ length: 25 }, (_, i) => status({ id: `${100 - i}` }));
    using app = await saving({ home: page });
    app.store.store.addStatus(status({ id: "200" }));
    app.store.store.existingFeed("home")?.push("200");

    await app.pass(2000);

    assertEquals(app.saved(), [["200", ...page.slice(0, 19).map(({ id }) => id)]]);
});

const held: [string, Options][] = [
    ["the account is unconfirmed", { session: { confirmed: false } }],
    ["there is no account", { session: { account: undefined } }],
    ["another account is current", { session: { currentId: "2" } }],
    ["the instance is only a saved one", { instance: { current: instance, confirmed: false } }],
    ["there is no instance", { instance: { confirmed: true } }],
    ["home was never loaded", { home: [], load: false }],
];

for (const [name, options] of held) {
    Deno.test(`nothing is saved while ${name}`, async () => {
        using app = await saving(options);

        await app.pass(10_000);

        assertEquals(app.saved().filter((write) => write !== "deleted"), []);
    });
}

Deno.test("the saver neither makes nor loads the home feed", async () => {
    using app = await saving({ load: false });

    await app.pass(10_000);

    assertEquals(app.store.store.existingFeed("home"), undefined);
    assertEquals(app.server.asked, 0);
});

Deno.test("nothing is saved while home is only what was saved before", async () => {
    using app = await saving({ home: [], load: false });
    app.store.store.seedFeed("home", [status({ id: "1" })]);

    await app.pass(10_000);
    const cached = app.saved();
    await app.feed().refresh();
    await app.pass(2000);

    assertEquals(cached, []);
    assertEquals(app.writes.length, 1);
});

Deno.test("nothing is saved while home is stale", async () => {
    using app = await saving();

    app.store.store.existingFeed("home")?.markStale();
    await app.pass(10_000);

    assertEquals(app.saved(), []);
});

Deno.test("a failed older page doesn't stop home from being saved", async () => {
    using app = await saving();

    app.server.fail = true;
    await app.feed().loadOlder();
    const { error } = app.feed();
    await app.pass(2000);

    assertEquals(error, "down");
    assertEquals(app.saved(), [["1"]]);
});

Deno.test("a post made on a home that failed to load isn't saved as home", async () => {
    using app = await saving({ home: [], load: false });
    app.server.fail = true;
    await app.feed().loadNewest();

    app.store.store.addStatus(status({ id: "9" }));
    app.feed().prepend("9");
    await app.pass(10_000);

    assertEquals(app.feed().ids, ["9"]);
    assertEquals(app.saved(), []);
});

Deno.test("nothing is saved while home has failed to load", async () => {
    using app = await saving({ home: [], load: false });

    app.server.fail = true;
    await app.feed().loadNewest();
    await app.pass(10_000);

    assertEquals(app.saved(), []);
});

Deno.test("changes within 2 s are one write, of what is current when it happens", async () => {
    using app = await saving();
    const push = async (id: string) => {
        app.store.store.addStatus(status({ id }));
        app.store.store.existingFeed("home")?.push(id);
        await app.pass(900);
    };

    await push("2");
    await push("3");
    await app.pass(200);
    const first = app.saved();
    await app.pass(10_000);

    assertEquals(first, [["3", "2", "1"]]);
    assertEquals(app.writes.length, 1);
});

Deno.test("an edited status is saved again", async () => {
    using app = await saving();
    await app.pass(2000);

    app.store.store.addStatus(status({ id: "1", content: "<p>Edited</p>" }));
    await app.pass(2000);

    assertEquals(
        app.writes.map((write) => write === "deleted" ? write : write.home[0]?.content),
        ["<p>Hello</p>", "<p>Edited</p>"],
    );
});

const gone: [string, Partial<SessionNow>][] = [
    ["logged out", { account: undefined, confirmed: false, currentId: undefined }],
    ["switched away from", { currentId: "2" }],
    ["refused", { account: undefined, confirmed: false, currentId: "2" }],
];

for (const [name, next] of gone) {
    Deno.test(`the record of an account that is ${name} is deleted, and its timer dropped`, async () => {
        using app = await saving();

        await app.change(next);
        await app.pass(10_000);

        assertEquals(app.saved(), ["deleted"]);
    });
}

Deno.test("an account is only taken as gone once the first check has ended", async () => {
    using app = await saving({
        session: { account: undefined, loading: true, currentId: undefined },
    });
    const before = app.saved();

    await app.change({ loading: false, currentId: undefined });

    assertEquals(before, []);
    assertEquals(app.saved(), ["deleted"]);
});

Deno.test("the next account is saved after the last one's record is deleted", async () => {
    using app = await saving();
    await app.pass(2000);
    const next = credentialAccount({ id: "2" });
    app.stored.id = "2";

    await app.change({ account: next, currentId: "2" });
    await app.pass(2000);

    assertEquals(
        app.writes.map((write) => write === "deleted" ? write : write.account.id),
        ["1", "deleted", "2"],
    );
});

Deno.test("the next account's save waits 2 s of its own", async () => {
    using app = await saving();
    await app.pass(1000);
    app.stored.id = "2";

    await app.change({ account: credentialAccount({ id: "2" }), currentId: "2" });
    await app.pass(1000);
    const early = app.saved();
    await app.pass(1000);

    assertEquals([early, app.saved()], [["deleted"], ["deleted", ["1"]]]);
});

Deno.test("a write that is still going doesn't land after a delete", async () => {
    using app = await saving();
    const release = app.hold();
    await app.pass(2000);

    await app.change({ account: undefined, confirmed: false, currentId: undefined });
    release();
    await app.pass(0);

    assertEquals(app.saved(), [["1"], "deleted"]);
    assertEquals(app.stored.held, undefined);
});

Deno.test("nothing is written once another tab has logged out", async () => {
    using app = await saving();

    app.stored.id = undefined;
    await app.pass(10_000);

    assertEquals(app.writes, []);
});

Deno.test("a failed write doesn't stop the next one", async () => {
    using app = await saving();
    app.failNext();
    await app.pass(2000);
    const failed = app.saved();

    app.store.store.addStatus(status({ id: "1", content: "<p>Edited</p>" }));
    await app.pass(2000);

    assertEquals(failed, []);
    assertEquals(app.saved(), [["1"]]);
});
