import { assert, assertEquals, assertThrows } from "@std/assert";
import { flushSync } from "svelte";
// Loaded here so that the compiled module, which imports it later, may read the client package.
import "../../api/mod.ts";
import { importRunes } from "../../testing/runes.ts";
import type { KeyValueStore } from "../context.ts";
import { memoryStore } from "../testing.ts";
import { deviceRecord } from "./mod.ts";

const { differ, Preferences } = await importRunes<typeof import("./state.svelte.ts")>(
    import.meta.resolve("./state.svelte.ts"),
);
const { Cell, inRoot, observe } = await importRunes<typeof import("../../testing/root.svelte.ts")>(
    import.meta.resolve("../../testing/root.svelte.ts"),
);

type Put = { readonly token: string; readonly data: Record<string, unknown> };

/** A server with one blob per token, which keeps what is saved. */
const fakeServer = (blobs: Record<string, Record<string, unknown>> = {}) => {
    const server = {
        blobs,
        gets: [] as string[],
        puts: [] as Put[],
        accountsFor: (token: string) => ({
            webPreferences: (): Promise<{ data: Record<string, unknown>; etag: string }> => {
                server.gets.push(token);

                return Promise.resolve({
                    data: structuredClone(server.blobs[token] ?? {}),
                    etag: "1",
                });
            },
            saveWebPreferences: (data: Record<string, unknown>): Promise<string> => {
                server.puts.push({ token, data: structuredClone(data) });
                server.blobs[token] = structuredClone(data);

                return Promise.resolve("2");
            },
        }),
    };

    return server;
};

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const alice = { id: "1", token: "token-a" };
const bob = { id: "2", token: "token-b" };

const setup = (
    options: {
        account?: typeof alice | undefined;
        store?: KeyValueStore & { readonly items?: Map<string, string> };
        server?: ReturnType<typeof fakeServer>;
        events?: EventTarget;
        sleep?: (ms: number) => Promise<void>;
        visibility?: ConstructorParameters<typeof Preferences>[0]["visibility"];
    } = {},
) => {
    const store = options.store ?? memoryStore();
    const server = options.server ?? fakeServer();
    const events = options.events ?? new EventTarget();
    const current = new Cell<typeof alice | undefined>(
        "account" in options ? options.account : alice,
    );
    let preferences!: InstanceType<typeof Preferences>;
    const stop = inRoot(() => {
        preferences = new Preferences({
            session: {
                get current() {
                    return current.value;
                },
            },
            store,
            accountsFor: server.accountsFor,
            sleep: options.sleep ?? (() => Promise.resolve()),
            events,
            visibility: options.visibility ?? {
                visibilityState: "hidden",
                addEventListener() {},
                removeEventListener() {},
            },
        });
    });
    flushSync();

    return { preferences, store, server, events, current, stop };
};

Deno.test("signed out, settings are kept on the device whatever their scope and nothing is saved", async () => {
    const { preferences, store, server, stop } = setup({ account: undefined });

    preferences.set("accent", "#123456");
    await settle();

    assertEquals(preferences.get("accent"), "#123456");
    assertEquals(preferences.status, "saved");
    assertEquals(deviceRecord(store).get().values, { accent: "#123456" });
    assertEquals(server.gets, []);
    stop();
});

Deno.test("signed out, a setting can't move to every device, so its value isn't lost", () => {
    const { preferences, store, stop } = setup({ account: undefined });
    preferences.setScope("accent", "device");
    preferences.set("accent", "#123456");

    assertThrows(() => preferences.setScope("accent", "all"), Error, "Sign in");

    assertEquals(preferences.scope("accent"), "device");
    assertEquals(deviceRecord(store).get().values, { accent: "#123456" });
    stop();
});

Deno.test("a setting that isn't set reads as its default", () => {
    const { preferences, stop } = setup({ account: undefined });

    assertEquals(preferences.get("textSize"), 16);
    assertEquals(preferences.get("theme"), "system");
    stop();
});

Deno.test("an invalid value is refused and nothing is written", () => {
    const { preferences, store, stop } = setup({ account: undefined });

    assertThrows(() => preferences.set("textSize", 99));

    assertEquals(store.items?.has("verso.preferences"), false);
    stop();
});

Deno.test("a signed-in account's synced settings apply from the cache at once and then from the server", async () => {
    const store = memoryStore({
        "verso.preferences.1": JSON.stringify({
            data: { version: 1, values: { accent: "#111111" } },
            etag: "1",
            unsaved: [],
        }),
    });
    const server = fakeServer({ "token-a": { version: 1, values: { accent: "#222222" } } });
    const { preferences, stop } = setup({ store, server });

    assertEquals(preferences.get("accent"), "#111111");

    await settle();

    assertEquals(preferences.get("accent"), "#222222");
    assertEquals(server.gets, ["token-a"]);
    stop();
});

Deno.test("an account-wide setting is saved to the server, and a device one is not", async () => {
    const { preferences, store, server, stop } = setup();
    await settle();

    preferences.set("accent", "#abcdef");
    preferences.set("theme", "dark");
    await settle();

    assertEquals(server.puts.length, 1);
    assertEquals(server.puts[0].data, { version: 1, values: { accent: "#abcdef" } });
    assertEquals(deviceRecord(store).get().values, { theme: "dark" });
    assertEquals(preferences.get("theme"), "dark");
    assertEquals(preferences.status, "saved");
    stop();
});

Deno.test("a device value of a setting that follows the account is ignored while signed in", async () => {
    const store = memoryStore();
    deviceRecord(store).set({ scopes: {}, values: { accent: "#111111" } });
    const { preferences, stop } = setup({ store });
    await settle();

    assertEquals(preferences.get("accent"), "#e6a9fe");
    stop();
});

Deno.test("moving a setting to the device copies its value there, and back copies it to the account", async () => {
    const server = fakeServer({ "token-a": { version: 1, values: { accent: "#222222" } } });
    const { preferences, store, stop } = setup({ server });
    await settle();

    preferences.setScope("accent", "device");

    assertEquals(preferences.scope("accent"), "device");
    assertEquals(deviceRecord(store).get(), {
        scopes: { accent: "device" },
        values: { accent: "#222222" },
    });

    preferences.set("accent", "#333333");
    preferences.setScope("accent", "all");
    await settle();

    assertEquals(preferences.scope("accent"), "all");
    assertEquals(preferences.get("accent"), "#333333");
    assertEquals(server.blobs["token-a"], { version: 1, values: { accent: "#333333" } });
    stop();
});

Deno.test("moving a setting to the scope it has changes nothing", async () => {
    const { preferences, store, server, stop } = setup();
    await settle();

    preferences.setScope("accent", "all");
    await settle();

    assertEquals(store.items?.has("verso.preferences"), false);
    assertEquals(server.puts, []);
    stop();
});

Deno.test("reading a setting in an effect runs it again when the device or the server changes it", async () => {
    const server = fakeServer({ "token-a": { version: 1, values: { accent: "#222222" } } });
    const { preferences, stop } = setup({ server });
    const { seen, stop: stopObserving } = observe(() => [
        preferences.get("accent"),
        preferences.get("theme"),
        preferences.status,
    ]);
    flushSync();

    await settle();
    flushSync();
    preferences.set("theme", "light");
    flushSync();
    await settle();
    flushSync();
    stopObserving();

    assertEquals(seen[0], ["#e6a9fe", "system", "saved"]);
    assertEquals(seen.at(-1), ["#222222", "light", "saved"]);
    stop();
});

Deno.test("another tab's change to the device record reaches an effect", () => {
    const { preferences, store, stop } = setup({ account: undefined });
    const { seen, stop: stopObserving } = observe(() => preferences.get("theme"));
    flushSync();

    deviceRecord(store).set({ scopes: {}, values: { theme: "dark" } });
    flushSync();
    stopObserving();

    assertEquals(seen, ["system", "dark"]);
    stop();
});

Deno.test("switching account saves the old one's changes and syncs the new one", async () => {
    const server = fakeServer({
        "token-a": { version: 1, values: {} },
        "token-b": { version: 1, values: { accent: "#bbbbbb" } },
    });
    const { preferences, current, stop } = setup({ server });
    await settle();
    preferences.set("accent", "#aaaaaa");

    current.value = bob;
    flushSync();
    await settle();

    assertEquals(server.blobs["token-a"], { version: 1, values: { accent: "#aaaaaa" } });
    assertEquals(server.gets, ["token-a", "token-b"]);
    assertEquals(preferences.get("accent"), "#bbbbbb");
    stop();
});

Deno.test("signing out saves the changes and goes back to the device's settings", async () => {
    const server = fakeServer();
    const { preferences, current, stop } = setup({ server });
    await settle();
    preferences.set("accent", "#aaaaaa");

    current.value = undefined;
    flushSync();
    await settle();

    assertEquals(server.blobs["token-a"], { version: 1, values: { accent: "#aaaaaa" } });
    assertEquals(preferences.get("accent"), "#e6a9fe");
    stop();
});

Deno.test("coming back online or into view fetches the settings again, while an account is synced", async () => {
    const listeners = new Map<string, () => void>();
    const server = fakeServer();
    const events = new EventTarget();
    const current = new Cell<typeof alice | undefined>(alice);
    const visibility = {
        visibilityState: "hidden" as DocumentVisibilityState,
        addEventListener: (type: string, listener: () => void) =>
            void listeners.set(type, listener),
        removeEventListener: (type: string) => void listeners.delete(type),
    };
    const stop = inRoot(() => {
        new Preferences({
            session: {
                get current() {
                    return current.value;
                },
            },
            store: memoryStore(),
            accountsFor: server.accountsFor,
            sleep: () => Promise.resolve(),
            events,
            visibility,
        });
    });
    flushSync();
    await settle();
    assertEquals(server.gets.length, 1);

    events.dispatchEvent(new Event("online"));
    await settle();
    assertEquals(server.gets.length, 2);

    listeners.get("visibilitychange")?.();
    await settle();
    assertEquals(server.gets.length, 2);

    visibility.visibilityState = "visible";
    listeners.get("visibilitychange")?.();
    await settle();
    assertEquals(server.gets.length, 3);

    current.value = undefined;
    flushSync();
    events.dispatchEvent(new Event("online"));
    await settle();

    assertEquals(server.gets.length, 3);
    assertEquals(listeners.size, 0);
    stop();
});

Deno.test("a store that is blocked reads as defaults and a device write throws", () => {
    const fail = (): never => {
        throw new DOMException("Blocked", "SecurityError");
    };
    const { preferences, stop } = setup({
        account: undefined,
        store: { getItem: fail, setItem: fail, removeItem: fail },
    });

    assertEquals(preferences.get("hideBackgrounds"), false);
    assertThrows(() => preferences.set("hideBackgrounds", true), DOMException);
    assert(preferences.status === "saved");
    stop();
});

Deno.test("setting two device settings keeps both", () => {
    const { preferences, store, stop } = setup({ account: undefined });

    preferences.set("theme", "dark");
    preferences.set("textSize", 20);

    assertEquals(deviceRecord(store).get().values, { theme: "dark", textSize: 20 });
    stop();
});

Deno.test("moving two settings to the device keeps both scopes and values", async () => {
    const { preferences, store, stop } = setup();
    await settle();

    preferences.setScope("accent", "device");
    preferences.setScope("customCss", "device");

    assertEquals(deviceRecord(store).get(), {
        scopes: { accent: "device", customCss: "device" },
        values: { accent: "#e6a9fe", customCss: "" },
    });
    stop();
});

Deno.test("coming back online saves the failed changes without waiting out the pause", async () => {
    const server = fakeServer();
    let offline = true;
    const accountsFor = (token: string) => ({
        ...server.accountsFor(token),
        saveWebPreferences: (data: Record<string, unknown>): Promise<string> =>
            offline
                ? Promise.reject(new TypeError("Failed to fetch"))
                : server.accountsFor(token).saveWebPreferences(data),
    });
    let paused = false;
    const { preferences, events, stop } = setup({
        server: { ...server, accountsFor },
        sleep: () => paused ? new Promise<void>(() => {}) : Promise.resolve(),
    });
    await settle();
    preferences.set("accent", "#abcdef");
    await settle();
    assertEquals(preferences.status, "offline");

    offline = false;
    paused = true;
    events.dispatchEvent(new Event("online"));
    await settle();

    assertEquals(server.puts.length, 1);
    assertEquals(server.puts[0].data, { version: 1, values: { accent: "#abcdef" } });
    assertEquals(preferences.status, "saved");
    stop();
});

Deno.test("coming back into view saves the failed changes", async () => {
    const server = fakeServer();
    let failing = true;
    const accountsFor = (token: string) => ({
        ...server.accountsFor(token),
        saveWebPreferences: (data: Record<string, unknown>): Promise<string> =>
            failing
                ? Promise.reject(new Error("boom"))
                : server.accountsFor(token).saveWebPreferences(data),
    });
    let onChange = (): void => {};
    const visibility = {
        visibilityState: "hidden" as DocumentVisibilityState,
        addEventListener: (_type: string, listener: () => void) => void (onChange = listener),
        removeEventListener: () => {},
    };
    let paused = false;
    const { preferences, stop } = setup({
        server: { ...server, accountsFor },
        visibility,
        sleep: () => paused ? new Promise<void>(() => {}) : Promise.resolve(),
    });
    await settle();
    preferences.set("accent", "#abcdef");
    await settle();
    assertEquals(preferences.status, "error");

    failing = false;
    paused = true;
    visibility.visibilityState = "visible";
    onChange();
    await settle();

    assertEquals(server.puts.length, 1);
    assertEquals(server.puts[0].data, { version: 1, values: { accent: "#abcdef" } });
    assertEquals(preferences.status, "saved");
    stop();
});

Deno.test("retry saves a change that failed to save, and with nothing to save it puts nothing", async () => {
    const server = fakeServer();
    let failing = true;
    const accountsFor = (token: string) => ({
        ...server.accountsFor(token),
        saveWebPreferences: (data: Record<string, unknown>): Promise<string> =>
            failing
                ? Promise.reject(new Error("boom"))
                : server.accountsFor(token).saveWebPreferences(data),
    });
    const { preferences, stop } = setup({ server: { ...server, accountsFor } });
    await settle();
    preferences.set("accent", "#abcdef");
    await settle();
    assertEquals(preferences.status, "error");

    failing = false;
    await preferences.retry();

    assertEquals(server.puts.length, 1);
    assertEquals(server.puts[0].data, { version: 1, values: { accent: "#abcdef" } });
    assertEquals(preferences.status, "saved");

    await preferences.retry();

    assertEquals(server.puts.length, 1);
    stop();
});

Deno.test("retry settles only once the save is done, also when it fails again", async () => {
    const server = fakeServer();
    let release!: () => void;
    let outcome: "ok" | "fail" = "fail";
    const accountsFor = (token: string) => ({
        ...server.accountsFor(token),
        saveWebPreferences: async (data: Record<string, unknown>): Promise<string> => {
            if (outcome === "fail") throw new Error("boom");

            await new Promise<void>((resolve) => release = resolve);

            return server.accountsFor(token).saveWebPreferences(data);
        },
    });
    const { preferences, stop } = setup({ server: { ...server, accountsFor } });
    await settle();
    preferences.set("accent", "#abcdef");
    await settle();

    outcome = "ok";
    let done = false;
    const retrying = preferences.retry().then(() => done = true);
    await settle();

    assertEquals(done, false);

    release();
    await retrying;

    assertEquals(preferences.status, "saved");

    outcome = "fail";
    preferences.set("accent", "#123456");
    await settle();
    await preferences.retry();

    assertEquals(preferences.status, "error");
    stop();
});

Deno.test("retry does nothing signed out", async () => {
    const { preferences, server, stop } = setup({ account: undefined });

    await preferences.retry();

    assertEquals(server.gets.length, 0);
    assertEquals(server.puts.length, 0);
    stop();
});

Deno.test("nothing listens to the device record once the preferences are stopped", () => {
    const added = new Set<EventListenerOrEventListenerObject>();
    const events = new EventTarget();
    const add = events.addEventListener.bind(events);
    const remove = events.removeEventListener.bind(events);
    events.addEventListener = (type, listener, options) => {
        if (type === "storage" && listener) added.add(listener);
        add(type, listener, options);
    };
    events.removeEventListener = (type, listener, options) => {
        if (type === "storage" && listener) added.delete(listener);
        remove(type, listener, options);
    };
    const { stop } = setup({ account: undefined, events });
    assertEquals(added.size, 1);

    stop();
    flushSync();

    assertEquals(added.size, 0);
});

Deno.test("an effect reading one setting runs again only when that setting changes", async () => {
    const server = fakeServer({ "token-a": { version: 1, values: {} } });
    const { preferences, stop } = setup({ server });
    preferences.setScope("theme", "all");
    preferences.setScope("accent", "device");
    const { seen, stop: stopObserving } = observe(() => preferences.get("theme"));
    flushSync();
    await settle();
    flushSync();
    const runs = seen.length;

    preferences.set("accent", "#123456");
    flushSync();

    assertEquals(seen.length, runs);

    preferences.setScope("accent", "all");
    preferences.set("accent", "#654321");
    flushSync();
    await settle();
    flushSync();

    assertEquals(seen.length, runs);

    preferences.set("theme", "dark");
    flushSync();

    assertEquals(seen.length, runs + 1);
    assertEquals(seen.at(-1), "dark");
    stopObserving();
    stop();
});

Deno.test("a reader of a setting's scope doesn't run again when its value changes", () => {
    const { preferences, stop } = setup({ account: undefined });
    const { seen, stop: stopObserving } = observe(() => preferences.scope("theme"));
    flushSync();

    preferences.set("theme", "dark");
    flushSync();

    assertEquals(seen, ["device"]);
    stopObserving();
    stop();
});

Deno.test("a device record that is already stored applies before any effect has run", () => {
    const store = memoryStore();
    deviceRecord(store).set({ scopes: {}, values: { theme: "dark" } });
    let preferences!: InstanceType<typeof Preferences>;

    const stop = inRoot(() => {
        preferences = new Preferences({ session: { current: undefined }, store });
        assertEquals(preferences.get("theme"), "dark");
    });

    stop();
});

Deno.test("reactive state read while an account's sync starts doesn't start it again", async () => {
    const server = fakeServer();
    const unrelated = new Cell(0);
    let started = 0;
    const current = new Cell<typeof alice | undefined>(alice);
    const stop = inRoot(() => {
        new Preferences({
            session: {
                get current() {
                    return current.value;
                },
            },
            store: memoryStore(),
            accountsFor: (token) => {
                started++;
                void unrelated.value;

                return server.accountsFor(token);
            },
            sleep: () => Promise.resolve(),
            events: new EventTarget(),
        });
    });
    flushSync();
    await settle();

    unrelated.value = 1;
    flushSync();
    await settle();

    assertEquals(started, 1);
    stop();
});

Deno.test("two setting values differ unless they are the same primitive or the same JSON", () => {
    assertEquals(differ("dark", "dark"), false);
    assertEquals(differ(16, 16), false);
    assertEquals(differ(NaN, NaN), false);
    assertEquals(differ("dark", "light"), true);
    assertEquals(differ(16, "16"), true);
    assertEquals(differ(null, {}), true);
    assertEquals(differ({ a: [1, 2] }, { a: [1, 2] }), false);
    assertEquals(differ([1, 2], [1, 2]), false);
    assertEquals(differ({ a: [1, 2] }, { a: [1, 3] }), true);
    assertEquals(differ([1, 2], [2, 1]), true);
});
