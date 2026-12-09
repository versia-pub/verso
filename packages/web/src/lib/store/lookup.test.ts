import { assertEquals } from "@std/assert";
import type { Status } from "../api/mod.ts";
import { status } from "../api/testing.ts";
import { StatusLookup } from "./lookup.ts";
import { Store } from "./store.ts";

const setup = (
    answer: (ids: readonly string[]) => Status[] = (ids) => ids.map((id) => status({ id })),
) => {
    const store = new Store();
    const calls: (readonly string[])[] = [];
    const errors: unknown[] = [];
    const lookup = new StatusLookup(store, (ids) => {
        calls.push(ids);

        return Promise.resolve(answer(ids));
    }, (error) => errors.push(error));

    return { store, calls, errors, lookup };
};

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

Deno.test("wants in one tick make one request, once per id", async () => {
    const { calls, lookup, store } = setup();

    lookup.want("9");
    lookup.want("10");
    lookup.want("9");
    await settle();

    assertEquals(calls, [["9", "10"]]);
    assertEquals(store.status("10")?.id, "10");
});

Deno.test("25 ids make two requests of 20 and 5", async () => {
    const { calls, lookup } = setup();

    for (let i = 1; i <= 25; i++) lookup.want(String(i));
    await settle();

    assertEquals(calls.map((ids) => ids.length), [20, 5]);
});

Deno.test("ids the store has, or that are missing or asked for, are not requested", async () => {
    const { calls, lookup, store } = setup();
    store.addStatus(status({ id: "1" }));
    store.markMissing(["2"]);

    lookup.want("1");
    lookup.want("2");
    lookup.want("3");
    await settle();
    lookup.want("3");
    await settle();

    assertEquals(calls, [["3"]]);
});

Deno.test("ids absent from the response become missing, whatever the response order", async () => {
    const { lookup, store } = setup((ids) =>
        ids.filter((id) => id !== "9").reverse().map((id) => status({ id }))
    );
    const seen: string[] = [];
    store.listen("status:9", () => seen.push("9"));

    lookup.want("9");
    lookup.want("10");
    await settle();

    assertEquals(store.missing("9"), true);
    assertEquals(store.missing("10"), false);
    assertEquals(store.status("10")?.id, "10");
    assertEquals(seen, ["9"]);
});

Deno.test("an empty response marks every id missing", async () => {
    const { lookup, store } = setup(() => []);

    lookup.want("9");
    lookup.want("10");
    await settle();

    assertEquals([store.missing("9"), store.missing("10")], [true, true]);
});

Deno.test("a rejected request reports the error and is not retried", async () => {
    const failure = new Error("offline");
    const store = new Store();
    const errors: unknown[] = [];
    let calls = 0;
    const lookup = new StatusLookup(store, () => {
        calls++;

        return Promise.reject(failure);
    }, (error) => errors.push(error));

    lookup.want("9");
    await settle();
    lookup.want("9");
    await settle();

    assertEquals(errors, [failure]);
    assertEquals(calls, 1);
    assertEquals(store.status("9"), undefined);
    assertEquals(store.missing("9"), false);
});

Deno.test("an id added to the store while its request is in flight is not missing", async () => {
    const store = new Store();
    const lookup = new StatusLookup(store, () => {
        store.addStatus(status({ id: "9" }));

        return Promise.resolve([]);
    }, () => {});

    lookup.want("9");
    await settle();

    assertEquals(store.missing("9"), false);
    assertEquals(store.status("9")?.id, "9");
});

Deno.test("wants in separate ticks make separate requests", async () => {
    const { calls, lookup } = setup();

    lookup.want("a");
    await settle();
    lookup.want("b");
    await settle();

    assertEquals(calls, [["a"], ["b"]]);
});

Deno.test("an id repeated across the batch boundary is requested once", async () => {
    const { calls, lookup } = setup();

    for (let i = 1; i <= 20; i++) lookup.want(String(i));
    lookup.want("20");
    lookup.want("21");
    await settle();

    assertEquals(calls.map((ids) => ids.length), [20, 1]);
    assertEquals(new Set(calls.flat()).size, 21);
});
