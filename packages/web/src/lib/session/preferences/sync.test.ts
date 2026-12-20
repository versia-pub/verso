import { assert, assertEquals, assertThrows } from "@std/assert";
import { ApiError } from "../../api/mod.ts";
import type { KeyValueStore } from "../context.ts";
import { PreferenceSync, type SyncStatus } from "./sync.ts";
import { memoryStore } from "../testing.ts";

const cacheKey = "verso.preferences.7";

type Put = { readonly data: Record<string, unknown>; readonly ifMatch: string | undefined };

/** A server that keeps one blob under an ETag, and answers 412 to a stale `If-Match`. */
const fakeServer = (data: Record<string, unknown> = {}, etag = "1") => {
    const server = {
        data,
        etag,
        gets: 0,
        puts: [] as Put[],
        /** Errors the next PUTs throw, one each. */
        failures: [] as unknown[],
        /** Errors the next GETs throw, one each. */
        getFailures: [] as unknown[],
        /** While set, a PUT waits for it before it is applied. */
        gate: undefined as Promise<void> | undefined,
        /** While set, a GET waits for it after reading the server, so its answer is stale. */
        getGate: undefined as Promise<void> | undefined,
        /** Called when a PUT arrives, before it waits. */
        onPut: undefined as (() => void) | undefined,
    };

    const accounts = {
        webPreferences: async (): Promise<{ data: Record<string, unknown>; etag: string }> => {
            server.gets++;
            const failure = server.getFailures.shift();
            if (failure !== undefined) throw failure;

            const answer = { data: structuredClone(server.data), etag: server.etag };
            await server.getGate;

            return answer;
        },
        saveWebPreferences: async (
            data: Record<string, unknown>,
            options: { readonly ifMatch?: string } = {},
        ): Promise<string> => {
            server.puts.push({ data: structuredClone(data), ifMatch: options.ifMatch });
            server.onPut?.();

            const failure = server.failures.shift();
            if (failure !== undefined) throw failure;
            await server.gate;
            if (options.ifMatch !== undefined && options.ifMatch !== server.etag) throw conflict();

            server.data = structuredClone(data);
            server.etag = String(Number(server.etag) + 1);

            return server.etag;
        },
    };

    return Object.assign(server, { accounts });
};

const conflict = (): ApiError =>
    new ApiError(412, "Precondition Failed", undefined, undefined, undefined, undefined);

/** Lets the promises and zero-delay timers that are ready run. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

const setup = (
    server = fakeServer(),
    options: { store?: KeyValueStore; sleep?: (ms: number) => Promise<void> } = {},
) => {
    const store = options.store ?? memoryStore();
    const events = new EventTarget();
    const sleeps: number[] = [];
    const sync = new PreferenceSync({
        accounts: server.accounts,
        store,
        accountId: "7",
        sleep: options.sleep ?? ((ms) => {
            sleeps.push(ms);

            return Promise.resolve();
        }),
        events,
    });

    return { sync, store, server, sleeps, events };
};

const cached = (store: KeyValueStore) => JSON.parse(store.getItem(cacheKey) ?? "null");

Deno.test("values are read from the cache before any fetch, leniently", () => {
    const store = memoryStore({
        [cacheKey]: JSON.stringify({
            data: { version: 1, values: { theme: "dark", textSize: 99, accent: "#ABCDEF" } },
            etag: '"3"',
            unsaved: [],
        }),
    });

    const { sync } = setup(fakeServer(), { store });

    assertEquals(sync.values(), { theme: "dark", accent: "#abcdef" });
    assertEquals(sync.status, "saved");
});

Deno.test("the values are parsed once until the cache changes", () => {
    const { sync } = setup();
    sync.set("theme", "dark");

    const first = sync.values();

    assert(sync.values() === first);

    sync.set("theme", "light");

    assert(sync.values() !== first);
    assertEquals(sync.values(), { theme: "light" });
});

Deno.test("a cache that is not what it should be reads as empty", () => {
    for (const raw of ["{", "null", "[]", '{"data":3,"etag":4,"unsaved":"x"}']) {
        const { sync } = setup(fakeServer(), { store: memoryStore({ [cacheKey]: raw }) });

        assertEquals(sync.values(), {});
        assertEquals(sync.status, "saved");
    }
});

Deno.test("an invalid value is refused and nothing is changed", () => {
    const { sync, server } = setup();

    assertThrows(() => sync.set("textSize", 99));
    assertThrows(() => sync.set("accent", "red"));

    assertEquals(sync.values(), {});
    assertEquals(server.puts.length, 0);
});

Deno.test("several sets within the wait are saved in one PUT with the fetched ETag", async () => {
    const server = fakeServer({ version: 1, values: { theme: "dark" } }, '"5"');
    const { sync, store, sleeps } = setup(server);
    await sync.refresh();

    sync.set("textSize", 20);
    sync.set("accent", "#ABCDEF");
    sync.set("textSize", 21);

    assertEquals(sync.status, "saving");
    await settle();

    assertEquals(sleeps, [1000]);
    assertEquals(server.puts, [{
        data: { version: 1, values: { theme: "dark", textSize: 21, accent: "#abcdef" } },
        ifMatch: '"5"',
    }]);
    assertEquals(sync.status, "saved");
    assertEquals(cached(store).unsaved, []);
    assertEquals(cached(store).etag, server.etag);
});

Deno.test("a set while a PUT runs stays unsaved and is saved next", async () => {
    const server = fakeServer({}, "1");
    let release = () => {};
    server.gate = new Promise((resolve) => release = resolve);
    const { sync, store } = setup(server);
    await sync.refresh();

    sync.set("textSize", 20);
    await settle();
    assertEquals(server.puts.length, 1);

    sync.set("textSize", 22);
    sync.set("theme", "dark");
    server.gate = undefined;
    release();
    await settle();

    assertEquals(server.puts.length, 2);
    assertEquals(server.puts[1], {
        data: { version: 1, values: { textSize: 22, theme: "dark" } },
        ifMatch: "2",
    });
    assertEquals(sync.status, "saved");
    assertEquals(cached(store).unsaved, []);
});

Deno.test("a key set again during a PUT is not marked saved by it", async () => {
    const server = fakeServer({}, "1");
    let release = () => {};
    server.gate = new Promise((resolve) => release = resolve);
    const { sync, store } = setup(server, { sleep: () => Promise.resolve() });
    await sync.refresh();
    sync.set("textSize", 20);
    await settle();

    sync.set("textSize", 22);
    server.failures.push(new TypeError("fetch failed"));
    server.gate = undefined;
    release();
    await settle();

    assertEquals(server.puts.length, 2);
    assertEquals(server.puts[1]?.data, { version: 1, values: { textSize: 22 } });
    assertEquals(cached(store).unsaved, ["textSize"]);
    assertEquals(sync.status, "offline");
    assertEquals(server.data, { version: 1, values: { textSize: 20 } });
    assertEquals(sync.values(), { textSize: 22 });
});

Deno.test("a conflict fetches again, keeps the unsaved keys over the server's and saves again", async () => {
    const server = fakeServer({ version: 1, values: { theme: "dark" } }, "1");
    const { sync, store } = setup(server);
    await sync.refresh();
    server.data = { version: 1, values: { theme: "light", accent: "#000000", textSize: 14 } };
    server.etag = "9";

    sync.set("theme", "dark");
    sync.set("accent", "#ffffff");
    await settle();

    assertEquals(server.puts.map((put) => put.ifMatch), ["1", "9"]);
    assertEquals(server.data, {
        version: 1,
        values: { theme: "dark", accent: "#ffffff", textSize: 14 },
    });
    assertEquals(sync.status, "saved");
    assertEquals(sync.values(), { theme: "dark", accent: "#ffffff", textSize: 14 });
    assertEquals(cached(store).unsaved, []);
});

Deno.test("three conflicts in a row are an error, with the keys still unsaved", async () => {
    const server = fakeServer({}, "1");
    const { sync, store } = setup(server);
    await sync.refresh();
    server.failures.push(conflict(), conflict(), conflict());

    sync.set("theme", "dark");
    await settle();

    assertEquals(server.puts.length, 3);
    assertEquals(sync.status, "error");
    assertEquals(cached(store).unsaved, ["theme"]);
});

Deno.test("two conflicts and then a success is saved", async () => {
    const server = fakeServer({}, "1");
    const { sync } = setup(server);
    await sync.refresh();
    server.failures.push(conflict(), conflict());

    sync.set("theme", "dark");
    await settle();

    assertEquals(server.puts.length, 3);
    assertEquals(sync.status, "saved");
});

Deno.test("a network error is offline, keeps the key unsaved, and retry saves it", async () => {
    const server = fakeServer({}, "1");
    const { sync, store } = setup(server);
    await sync.refresh();
    server.failures.push(new TypeError("fetch failed"));

    sync.set("theme", "dark");
    await settle();

    assertEquals(sync.status, "offline");
    assertEquals(cached(store).unsaved, ["theme"]);

    await sync.retry();

    assertEquals(sync.status, "saved");
    assertEquals(server.data, { version: 1, values: { theme: "dark" } });
    assertEquals(cached(store).unsaved, []);
});

Deno.test("another error is an error status, and the next set tries again", async () => {
    const server = fakeServer({}, "1");
    const { sync } = setup(server);
    await sync.refresh();
    server.failures.push(new Error("boom"));

    sync.set("theme", "dark");
    await settle();

    assertEquals(sync.status, "error");

    sync.set("accent", "#000000");
    await settle();

    assertEquals(sync.status, "saved");
    assertEquals(server.data, { version: 1, values: { theme: "dark", accent: "#000000" } });
});

Deno.test("retry does nothing when nothing is unsaved", async () => {
    const server = fakeServer();
    const { sync } = setup(server);

    await sync.retry();

    assertEquals(server.puts.length, 0);
    assertEquals(sync.status, "saved");
});

Deno.test("a refresh puts the unsaved keys over the server's data and schedules a save", async () => {
    const store = memoryStore({
        [cacheKey]: JSON.stringify({
            data: { version: 1, values: { theme: "dark", accent: "#111111" } },
            etag: null,
            unsaved: ["theme"],
        }),
    });
    const server = fakeServer(
        { version: 2, values: { theme: "light", textSize: 18 }, extra: 1 },
        "4",
    );
    const { sync } = setup(server, { store });

    await sync.refresh();
    assertEquals(sync.values(), { theme: "dark", textSize: 18 });
    assertEquals(cached(store).etag, "4");
    assertEquals(cached(store).unsaved, ["theme"]);

    await settle();

    assertEquals(server.puts, [{
        data: { version: 2, values: { theme: "dark", textSize: 18 }, extra: 1 },
        ifMatch: "4",
    }]);
    assertEquals(sync.status, "saved");
});

Deno.test("a refresh with nothing unsaved takes the server's data and saves nothing", async () => {
    const server = fakeServer({ version: 1, values: { theme: "dark" } }, '"2"');
    const { sync } = setup(server);

    await sync.refresh();
    await settle();

    assertEquals(sync.values(), { theme: "dark" });
    assertEquals(server.puts.length, 0);
    assertEquals(sync.status, "saved");
});

Deno.test("a refresh that can't reach the server is offline and leaves the cache alone", async () => {
    const server = fakeServer();
    const store = memoryStore();
    const { sync } = setup(server, { store });
    sync.set("theme", "dark");
    await settle();
    const before = store.getItem(cacheKey);
    server.getFailures.push(new TypeError("fetch failed"));

    await sync.refresh();

    assertEquals(sync.status, "offline");
    assertEquals(store.getItem(cacheKey), before);
});

Deno.test("unknown keys and the version of the blob are kept on save", async () => {
    const server = fakeServer({ version: 4, values: { later: [1, 2] }, other: "x" }, "1");
    const { sync } = setup(server);
    await sync.refresh();

    sync.set("theme", "dark");
    await settle();

    assertEquals(server.data, {
        version: 4,
        values: { later: [1, 2], theme: "dark" },
        other: "x",
    });
});

Deno.test("a cache write by another tab tells the listeners, and so does a set", () => {
    const { sync, store, events } = setup();
    let calls = 0;
    const stop = sync.listen(() => calls++);
    const event = new Event("storage");
    Object.defineProperty(event, "key", { value: cacheKey });
    Object.defineProperty(event, "storageArea", { value: store });

    events.dispatchEvent(event);

    assertEquals(calls, 1);

    stop();
    events.dispatchEvent(event);

    assertEquals(calls, 1);
});

Deno.test("a status change tells the listeners", async () => {
    const { sync } = setup();
    const seen: SyncStatus[] = [];
    sync.listen(() => seen.push(sync.status));

    sync.set("theme", "dark");
    await settle();

    assertEquals(seen.includes("saving"), true);
    assertEquals(seen.at(-1), "saved");
});

Deno.test("blocked storage still syncs from memory, and set doesn't throw", async () => {
    const fail = (): never => {
        throw new DOMException("blocked", "SecurityError");
    };
    const store: KeyValueStore = { getItem: fail, setItem: fail, removeItem: fail };
    const server = fakeServer({ version: 1, values: { accent: "#111111" } }, "1");
    const { sync } = setup(server, { store });
    await sync.refresh();

    sync.set("theme", "dark");
    await settle();

    assertEquals(sync.values(), { accent: "#111111", theme: "dark" });
    assertEquals(server.puts.length, 1);
    assertEquals(server.puts[0]?.ifMatch, "1");
    assertEquals(sync.status, "saved");
});

Deno.test("a full store keeps the changes in memory for this instance", async () => {
    const inner = memoryStore();
    const store: KeyValueStore = {
        ...inner,
        setItem: () => {
            throw new DOMException("full", "QuotaExceededError");
        },
    };
    const server = fakeServer();
    const { sync } = setup(server, { store });

    sync.set("theme", "dark");
    assertEquals(sync.values(), { theme: "dark" });
    await settle();

    assertEquals(server.data, { version: 1, values: { theme: "dark" } });
    assertEquals(sync.status, "saved");
});

Deno.test("stop drops a save that hasn't started and leaves the key unsaved in the cache", async () => {
    let release = () => {};
    const wait = new Promise<void>((resolve) => release = resolve);
    const server = fakeServer();
    const { sync, store } = setup(server, { sleep: () => wait });

    sync.set("theme", "dark");
    sync.stop();
    release();
    await settle();

    assertEquals(server.puts.length, 0);
    assertEquals(cached(store).unsaved, ["theme"]);
    assertEquals(cached(store).data, { version: 1, values: { theme: "dark" } });
});

Deno.test("a new instance saves the keys a stopped one left, after its refresh", async () => {
    const store = memoryStore();
    const server = fakeServer({ version: 1, values: { accent: "#111111" } }, "3");
    const first = setup(server, { store, sleep: () => new Promise(() => {}) });
    first.sync.set("theme", "dark");
    first.sync.stop();

    const second = setup(server, { store });
    await second.sync.refresh();
    await settle();

    assertEquals(server.data, { version: 1, values: { accent: "#111111", theme: "dark" } });
    assertEquals(second.sync.status, "saved");
});

Deno.test("flush saves at once and waits for a save that is running", async () => {
    const server = fakeServer({}, "1");
    let release = () => {};
    server.gate = new Promise((resolve) => release = resolve);
    const { sync } = setup(server, { sleep: () => new Promise(() => {}) });
    await sync.refresh();

    sync.set("theme", "dark");
    const flushed = sync.flush();
    await settle();
    assertEquals(server.puts.length, 1);

    server.gate = undefined;
    release();
    await flushed;

    assertEquals(server.data, { version: 1, values: { theme: "dark" } });
    assertEquals(server.puts.length, 1);
});

/** A sleep that waits until the test resolves it, oldest first. */
const manualSleep = () => {
    const pending: (() => void)[] = [];

    return {
        pending,
        sleep: (): Promise<void> => new Promise((resolve) => pending.push(resolve)),
    };
};

Deno.test("a GET that began before a save finished doesn't overwrite what the save stored", async () => {
    const server = fakeServer({}, "1");
    const { sync, store } = setup(server);
    let release = () => {};
    server.getGate = new Promise((resolve) => release = resolve);

    const refreshing = sync.refresh();
    await settle();
    sync.set("theme", "dark");
    await settle();
    assertEquals(server.puts.length, 1);

    release();
    await refreshing;

    assertEquals(sync.values(), { theme: "dark" });
    assertEquals(cached(store).etag, "2");
    assertEquals(cached(store).unsaved, []);
    assertEquals(sync.status, "saved");
});

Deno.test("a stopped sync with a dropped scheduled save is not saving", () => {
    const { sleep } = manualSleep();
    const { sync } = setup(fakeServer(), { sleep });

    sync.set("theme", "dark");
    assertEquals(sync.status, "saving");

    sync.stop();

    assertEquals(sync.status, "saved");
});

Deno.test("stop while a PUT runs lets it finish and saves nothing more", async () => {
    const server = fakeServer({}, "1");
    let release = () => {};
    server.gate = new Promise((resolve) => release = resolve);
    const { sync, store } = setup(server);
    await sync.refresh();
    sync.set("theme", "dark");
    await settle();

    sync.stop();
    sync.set("accent", "#000000");
    server.gate = undefined;
    release();
    await settle();

    assertEquals(server.puts.length, 1);
    assertEquals(cached(store).unsaved, ["accent"]);
});

Deno.test("a flush leaves a stale timer that does nothing, and a later set waits in full", async () => {
    const server = fakeServer({}, "1");
    const { sleep, pending } = manualSleep();
    const { sync } = setup(server, { sleep });
    await sync.refresh();

    sync.set("theme", "dark");
    await sync.flush();
    assertEquals(server.puts.length, 1);

    sync.set("accent", "#000000");
    assertEquals(pending.length, 2);

    pending[0]?.();
    await settle();
    assertEquals(server.puts.length, 1);
    assertEquals(sync.status, "saving");

    pending[1]?.();
    await settle();
    assertEquals(server.puts.length, 2);
    assertEquals(sync.status, "saved");
});

Deno.test("a set that makes the settings over 256 KiB throws and changes nothing", async () => {
    const server = fakeServer({ version: 1, values: {}, extra: "x".repeat(256 * 1024) }, "1");
    const { sync, store } = setup(server);
    await sync.refresh();
    const before = store.getItem(cacheKey);

    assertThrows(() => sync.set("theme", "dark"), RangeError);

    assertEquals(store.getItem(cacheKey), before);
    assertEquals(sync.values(), {});
    await settle();
    assertEquals(server.puts.length, 0);
});

Deno.test("a GET that fails during a conflict retry is offline", async () => {
    const server = fakeServer({}, "1");
    const { sync, store } = setup(server);
    await sync.refresh();
    server.failures.push(conflict());
    server.getFailures.push(new TypeError("fetch failed"));

    sync.set("theme", "dark");
    await settle();

    assertEquals(server.puts.length, 1);
    assertEquals(sync.status, "offline");
    assertEquals(cached(store).unsaved, ["theme"]);
});

Deno.test("retry after an error that now succeeds clears the status", async () => {
    const server = fakeServer({}, "1");
    const { sync } = setup(server);
    await sync.refresh();
    server.failures.push(new Error("boom"));
    sync.set("theme", "dark");
    await settle();
    assertEquals(sync.status, "error");

    await sync.retry();

    assertEquals(sync.status, "saved");
});

Deno.test("a set while the status is error goes to saving", async () => {
    const server = fakeServer({}, "1");
    const { sleep } = manualSleep();
    const { sync } = setup(server, { sleep: (ms) => ms === 1000 ? sleep() : Promise.resolve() });
    await sync.refresh();
    server.failures.push(new Error("boom"));
    sync.set("theme", "dark");
    await sync.flush();
    assertEquals(sync.status, "error");

    sync.set("accent", "#000000");

    assertEquals(sync.status, "saving");
});

Deno.test("an empty ETag from the server is stored as never fetched", async () => {
    const server = fakeServer({}, "");
    const { sync, store } = setup(server);

    await sync.refresh();
    assertEquals(cached(store).etag, null);

    sync.set("theme", "dark");
    await settle();

    assertEquals(server.puts[0]?.ifMatch, undefined);
});

const never = (): Promise<void> => new Promise(() => {});

const seeded = (cache: Record<string, unknown>) =>
    memoryStore({ [cacheKey]: JSON.stringify(cache) });

Deno.test("unsaved keys in the cache that aren't settings are dropped", () => {
    const store = seeded({
        data: { version: 1, values: { theme: "dark" } },
        etag: null,
        unsaved: ["bogus", "theme"],
    });
    const { sync } = setup(fakeServer(), { store, sleep: never });

    sync.set("accent", "#000000");

    assertEquals(cached(store).unsaved, ["theme", "accent"]);
});

Deno.test("settings of exactly 256 KiB are accepted", () => {
    const blob = (extra: string) => ({ version: 1, values: {}, extra });
    const probeStore = seeded({ data: blob(""), etag: null, unsaved: [] });
    setup(fakeServer(), { store: probeStore, sleep: never }).sync.set("theme", "dark");
    const base = new TextEncoder().encode(JSON.stringify(cached(probeStore).data)).length;
    const store = seeded({
        data: blob("x".repeat(256 * 1024 - base)),
        etag: null,
        unsaved: [],
    });
    const { sync } = setup(fakeServer(), { store, sleep: never });

    sync.set("theme", "dark");

    assertEquals(sync.values(), { theme: "dark" });
});

Deno.test("a new instance with unsaved keys and no save scheduled is saving", () => {
    const store = seeded({
        data: { version: 1, values: { theme: "dark" } },
        etag: null,
        unsaved: ["theme"],
    });

    const { sync } = setup(fakeServer(), { store, sleep: never });

    assertEquals(sync.status, "saving");
});

Deno.test("a failed refresh is offline and schedules no save", async () => {
    const store = seeded({
        data: { version: 1, values: { theme: "dark" } },
        etag: null,
        unsaved: ["theme"],
    });
    const server = fakeServer();
    server.getFailures.push(new TypeError("fetch failed"));
    const { sync } = setup(server, { store });

    await sync.refresh();
    await settle();

    assertEquals(sync.status, "offline");
    assertEquals(server.puts.length, 0);
});

Deno.test("a refresh waits for a save that is running before it fetches", async () => {
    const server = fakeServer({}, "1");
    let release = () => {};
    server.gate = new Promise((resolve) => release = resolve);
    const { sync } = setup(server);
    sync.set("theme", "dark");
    await settle();
    assertEquals(server.puts.length, 1);

    const refreshing = sync.refresh();
    await settle();

    assertEquals(server.gets, 0);

    release();
    await refreshing;

    assertEquals(server.gets, 1);
});

Deno.test("a stopped sync tells no listeners when a running save ends", async () => {
    const server = fakeServer({}, "1");
    let release = () => {};
    server.gate = new Promise((resolve) => release = resolve);
    const { sync } = setup(server);
    sync.set("theme", "dark");
    await settle();
    let calls = 0;
    sync.listen(() => calls++);

    sync.stop();
    release();
    await settle();

    assertEquals(calls, 0);
});

Deno.test("after a store write fails and a later one works, reads come from the store", () => {
    const inner = memoryStore();
    let writes = 0;
    const store: KeyValueStore = {
        ...inner,
        setItem: (key, value) => {
            if (writes++ === 0) throw new DOMException("full", "QuotaExceededError");
            inner.setItem(key, value);
        },
    };
    const { sync, events } = setup(fakeServer(), { store, sleep: never });
    sync.set("theme", "dark");
    sync.set("accent", "#000000");

    inner.setItem(
        cacheKey,
        JSON.stringify({
            data: { version: 1, values: { theme: "light" } },
            etag: null,
            unsaved: [],
        }),
    );
    const event = new Event("storage");
    Object.defineProperty(event, "key", { value: cacheKey });
    Object.defineProperty(event, "storageArea", { value: store });
    events.dispatchEvent(event);

    assertEquals(sync.values(), { theme: "light" });
});

Deno.test("a set tells the listeners before the wait is over", () => {
    const { sync } = setup(fakeServer(), { sleep: never });
    let calls = 0;
    sync.listen(() => calls++);

    sync.set("theme", "dark");

    // One for the cache write and one for the save being scheduled.
    assertEquals(calls, 2);
});

Deno.test("a refresh whose GET is older than a save still saves what the save left", async () => {
    const server = fakeServer({}, "1");
    let release = () => {};
    server.gate = new Promise((resolve) => release = resolve);
    let releaseGet = () => {};
    server.getGate = new Promise((resolve) => releaseGet = resolve);
    const { sync } = setup(server);

    const refreshing = sync.refresh();
    await settle();
    sync.set("theme", "dark");
    await settle();
    sync.set("accent", "#000000");
    server.failures.push(new TypeError("fetch failed"));
    release();
    await settle();
    assertEquals(server.puts.length, 2);
    assertEquals(sync.status, "offline");

    releaseGet();
    await refreshing;
    await settle();

    assertEquals(server.puts.length, 3);
    assertEquals(sync.status, "saved");
});

Deno.test("a successful refresh clears an earlier failure", async () => {
    const server = fakeServer();
    server.getFailures.push(new TypeError("fetch failed"));
    const { sync } = setup(server);
    await sync.refresh();
    assertEquals(sync.status, "offline");

    await sync.refresh();

    assertEquals(sync.status, "saved");
});

Deno.test("an empty ETag from a save is stored as never fetched", async () => {
    const server = fakeServer({}, "1");
    const ifMatches: (string | undefined)[] = [];
    server.accounts.saveWebPreferences = (_data, options) => {
        ifMatches.push(options?.ifMatch);

        return Promise.resolve("");
    };
    const { sync } = setup(server);
    await sync.refresh();

    sync.set("theme", "dark");
    await settle();
    sync.set("accent", "#000000");
    await settle();

    assertEquals(ifMatches, ["1", undefined]);
});

Deno.test("a server error that isn't a conflict is an error without a refetch", async () => {
    const server = fakeServer({}, "1");
    const { sync } = setup(server);
    await sync.refresh();
    server.failures.push(
        new ApiError(500, "Server Error", undefined, undefined, undefined, undefined),
    );

    sync.set("theme", "dark");
    await settle();

    assertEquals(server.puts.length, 1);
    assertEquals(server.gets, 1);
    assertEquals(sync.status, "error");
});
