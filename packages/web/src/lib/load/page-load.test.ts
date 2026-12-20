import { assertEquals } from "@std/assert";
import { flushSync } from "svelte";
import { importRunes } from "../testing/runes.ts";

const { PageLoad } = await importRunes<typeof import("./page-load.svelte.ts")>(
    import.meta.resolve("./page-load.svelte.ts"),
);
const { Cell, inRoot } = await importRunes<typeof import("../testing/root.svelte.ts")>(
    import.meta.resolve("../testing/root.svelte.ts"),
);

type Call = { key: string; signal: AbortSignal; done: PromiseWithResolvers<string | undefined> };

/** Lets the promise callbacks of a settled load run. */
const settle = async (): Promise<void> => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
    flushSync();
};

/** A page whose loads stay open until the test settles them. */
const setup = (keyed = true, toasts = true, cache = new Map<string, string>()) => {
    const keyCell = new Cell<string | undefined>(keyed ? "a" : undefined);
    const scopeCell = new Cell<unknown>(1);
    const calls: Call[] = [];
    const loads: { value: string; first: boolean; signal: AbortSignal }[] = [];
    let refreshFails = 0;
    let page!: InstanceType<typeof PageLoad<string, string>>;
    const stop = inRoot(() => {
        page = new PageLoad<string, string>({
            key: () => keyCell.value,
            scope: () => scopeCell.value,
            load: (each, signal) => {
                const done = Promise.withResolvers<string | undefined>();
                calls.push({ key: each, signal, done });

                return done.promise;
            },
            onload: (value, first, signal) => void loads.push({ value, first, signal }),
            onrefreshfail: toasts ? () => void refreshFails++ : undefined,
            cached: (each) => cache.get(each),
        });
    });
    flushSync();

    return { page, calls, loads, keyCell, scopeCell, stop, refreshFails: () => refreshFails };
};

Deno.test("a page loads its key, then shows the value", async () => {
    const { page, calls, stop } = setup();

    assertEquals(calls.map((call) => call.key), ["a"]);
    assertEquals(page.loaded, undefined);

    calls[0].done.resolve("one");
    await settle();
    stop();

    assertEquals(page.loaded, { key: "a", value: "one" });
    assertEquals(page.problem, undefined);
});

Deno.test("a load of nothing is a missing problem", async () => {
    const { page, calls, stop } = setup();

    calls[0].done.resolve(undefined);
    await settle();
    stop();

    assertEquals(page.loaded, undefined);
    assertEquals(page.problem, { key: "a", kind: "missing" });
});

Deno.test("a refresh that finds nothing drops the loaded value", async () => {
    const { page, calls, stop } = setup();
    calls[0].done.resolve("one");
    await settle();

    page.retry();
    flushSync();
    calls[1].done.resolve(undefined);
    await settle();
    stop();

    assertEquals(page.loaded, undefined);
    assertEquals(page.problem, { key: "a", kind: "missing" });
});

Deno.test("a failed first load is a failed problem", async () => {
    const { page, calls, loads, stop } = setup();

    calls[0].done.reject(new Error("no"));
    await settle();
    stop();

    assertEquals(page.problem, { key: "a", kind: "failed" });
    assertEquals(loads, []);
});

Deno.test("a success after a problem clears it", async () => {
    const { page, calls, stop } = setup();
    calls[0].done.reject(new Error("no"));
    await settle();

    page.retry();
    flushSync();
    calls[1].done.resolve("one");
    await settle();
    stop();

    assertEquals(page.problem, undefined);
    assertEquals(page.loaded, { key: "a", value: "one" });
});

Deno.test("without onrefreshfail, a failed refresh is a problem that the next success clears", async () => {
    const { page, calls, stop } = setup(true, false);
    calls[0].done.resolve("one");
    await settle();
    page.retry();
    flushSync();
    calls[1].done.reject(new Error("no"));
    await settle();

    const failed = page.problem;
    page.retry();
    flushSync();
    calls[2].done.resolve("two");
    await settle();
    stop();

    assertEquals(failed, { key: "a", kind: "failed" });
    assertEquals(page.problem, undefined);
    assertEquals(page.loaded, { key: "a", value: "two" });
});

Deno.test("retrying loads the same key again", async () => {
    const { page, calls, stop } = setup();
    calls[0].done.reject(new Error("no"));
    await settle();

    page.retry();
    flushSync();
    stop();

    assertEquals(calls.map((call) => call.key), ["a", "a"]);
    assertEquals(calls[0].signal.aborted, true);
});

Deno.test("another key clears what was loaded and loads the new key", async () => {
    const { page, calls, keyCell, stop } = setup();
    calls[0].done.resolve("one");
    await settle();

    keyCell.value = "b";
    flushSync();

    assertEquals(page.loaded, undefined);
    assertEquals(calls.map((call) => call.key), ["a", "b"]);

    calls[1].done.resolve("two");
    await settle();
    stop();

    assertEquals(page.loaded, { key: "b", value: "two" });
});

Deno.test("another scope clears what was loaded and a problem, and loads again", async () => {
    const { page, calls, scopeCell, stop } = setup();
    calls[0].done.resolve("one");
    await settle();

    scopeCell.value = 2;
    flushSync();

    assertEquals(page.loaded, undefined);
    assertEquals(calls.length, 2);

    calls[1].done.reject(new Error("no"));
    await settle();
    scopeCell.value = 3;
    flushSync();
    stop();

    assertEquals(page.problem, undefined);
});

Deno.test("a refresh of the loaded key keeps it shown, and says it isn't the first", async () => {
    const { page, calls, loads, stop } = setup();
    calls[0].done.resolve("one");
    await settle();

    page.retry();
    flushSync();

    assertEquals(page.loaded, { key: "a", value: "one" });

    calls[1].done.resolve("two");
    await settle();
    stop();

    assertEquals(loads.map(({ value, first }) => [value, first]), [["one", true], ["two", false]]);
});

Deno.test("a failed refresh calls onrefreshfail and keeps what was loaded", async () => {
    const { page, calls, refreshFails, stop } = setup();
    calls[0].done.resolve("one");
    await settle();

    page.retry();
    flushSync();
    calls[1].done.reject(new Error("no"));
    await settle();
    stop();

    assertEquals(refreshFails(), 1);
    assertEquals(page.problem, undefined);
    assertEquals(page.loaded, { key: "a", value: "one" });
});

Deno.test("a failed first load doesn't call onrefreshfail", async () => {
    const { calls, refreshFails, stop } = setup();

    calls[0].done.reject(new Error("no"));
    await settle();
    stop();

    assertEquals(refreshFails(), 0);
});

Deno.test("results of a load that was replaced or stopped are ignored", async () => {
    const { page, calls, loads, keyCell, refreshFails, stop } = setup();

    keyCell.value = "b";
    flushSync();
    calls[0].done.resolve("old");
    await settle();

    assertEquals(calls[0].signal.aborted, true);
    assertEquals(page.loaded, undefined);

    calls[1].done.reject(new Error("no"));
    stop();
    await settle();

    assertEquals(page.problem, undefined);
    assertEquals(loads, []);
    assertEquals(refreshFails(), 0);
});

Deno.test("an aborted load that failed or found nothing records no problem", async () => {
    const { page, calls, keyCell, stop } = setup();

    keyCell.value = "b";
    flushSync();
    calls[0].done.reject(new Error("no"));
    await settle();
    keyCell.value = "c";
    flushSync();
    calls[1].done.resolve(undefined);
    await settle();
    stop();

    assertEquals(page.problem, undefined);
});

Deno.test("a page with no key loads nothing, until it has one", async () => {
    const { page, calls, keyCell, stop } = setup(false);

    assertEquals(calls.length, 0);

    keyCell.value = "a";
    flushSync();
    calls[0].done.resolve("one");
    await settle();
    stop();

    assertEquals(page.loaded, { key: "a", value: "one" });
});

Deno.test("losing the key stops the load in flight", () => {
    const { calls, keyCell, stop } = setup();

    keyCell.value = undefined;
    flushSync();
    stop();

    assertEquals(calls.length, 1);
    assertEquals(calls[0].signal.aborted, true);
});

Deno.test("onload says whether the load is the first for the key", async () => {
    const { calls, loads, keyCell, stop } = setup();
    calls[0].done.resolve("one");
    await settle();

    keyCell.value = "b";
    flushSync();
    calls[1].done.resolve("two");
    await settle();
    stop();

    assertEquals(loads.map(({ value, first }) => [value, first]), [["one", true], ["two", true]]);
});

Deno.test("a cached value shows at once and the load refreshes it", async () => {
    const { page, calls, loads, stop } = setup(true, true, new Map([["a", "kept"]]));

    const shown = page.loaded;
    calls[0].done.resolve("one");
    await settle();
    stop();

    assertEquals(shown, { key: "a", value: "kept" });
    assertEquals(calls.map((call) => call.key), ["a"]);
    assertEquals(loads.map(({ value, first }) => [value, first]), [["one", false]]);
});

Deno.test("a failed load of a cached value calls onrefreshfail and keeps it", async () => {
    const { page, calls, refreshFails, stop } = setup(true, true, new Map([["a", "kept"]]));

    calls[0].done.reject(new Error("no"));
    await settle();
    stop();

    assertEquals(refreshFails(), 1);
    assertEquals(page.problem, undefined);
    assertEquals(page.loaded, { key: "a", value: "kept" });
});

Deno.test("another key with a cached value shows it in place of the old one", () => {
    const { page, keyCell, stop } = setup(true, true, new Map([["b", "kept"]]));

    keyCell.value = "b";
    flushSync();
    stop();

    assertEquals(page.loaded, { key: "b", value: "kept" });
});

Deno.test("what the cache reads doesn't rerun the load", async () => {
    const kept = new Cell("kept");
    const calls: string[] = [];
    let page!: InstanceType<typeof PageLoad<string, string>>;
    const stop = inRoot(() => {
        page = new PageLoad<string, string>({
            key: () => "a",
            scope: () => 1,
            load: (each) => {
                calls.push(each);

                return Promise.resolve("one");
            },
            cached: () => kept.value,
        });
    });
    flushSync();
    await settle();

    kept.value = "changed";
    flushSync();
    stop();

    assertEquals(calls, ["a"]);
    assertEquals(page.loaded, { key: "a", value: "one" });
});
