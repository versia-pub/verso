import { assertEquals } from "@std/assert";
import type { Status } from "../api/mod.ts";
import { status } from "../api/testing.ts";
import { StatusLookup, storeWithLookup } from "./lookup.ts";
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

/** A lookup whose requests wait until answered or failed. */
const held = () => {
    const store = new Store();
    const calls: (readonly string[])[] = [];
    const errors: unknown[] = [];
    const requests: PromiseWithResolvers<Status[]>[] = [];
    const lookup = new StatusLookup(store, (ids) => {
        const request = Promise.withResolvers<Status[]>();
        calls.push(ids);
        requests.push(request);

        return request.promise;
    }, (error) => errors.push(error));

    return { store, calls, errors, requests, lookup };
};

/** Whether `load` has resolved, checked after what is due has run. */
const watch = (load: Promise<void>) => {
    const state = { done: false };
    void load.then(() => (state.done = true));

    return state;
};

Deno.test("load resolves once the statuses are in the store", async () => {
    const { calls, lookup, store } = setup();

    await lookup.load(["9", "10", "9"]);

    assertEquals(calls, [["9", "10"]]);
    assertEquals(store.status("10")?.id, "10");
});

Deno.test("load of nothing, or of what is stored or missing, asks for nothing", async () => {
    const { calls, lookup, store } = setup();
    store.addStatus(status({ id: "1" }));
    store.markMissing(["2"]);

    await lookup.load([]);
    await lookup.load(["1", "2"]);

    assertEquals(calls, []);
});

Deno.test("load waits for an id that want has in flight, without asking again", async () => {
    const { calls, lookup, requests } = held();
    lookup.want("9");
    await settle();

    const load = watch(lookup.load(["9"]));
    await settle();
    const before = load.done;
    requests[0]?.resolve([status({ id: "9" })]);
    await settle();

    assertEquals(calls, [["9"]]);
    assertEquals([before, load.done], [false, true]);
});

Deno.test("load of an id fetched before resolves at once, even if that request failed", async () => {
    const { calls, lookup, requests } = held();
    lookup.want("9");
    await settle();
    requests[0]?.reject(new Error("offline"));
    await settle();

    await lookup.load(["9"]);

    assertEquals(calls.length, 1);
});

Deno.test("load of 25 ids waits for both requests", async () => {
    const { calls, lookup, requests } = held();
    const load = watch(lookup.load(Array.from({ length: 25 }, (_, i) => String(i))));
    await settle();

    requests[0]?.resolve([]);
    await settle();
    const before = load.done;
    requests[1]?.resolve([]);
    await settle();

    assertEquals(calls.map((ids) => ids.length), [20, 5]);
    assertEquals([before, load.done], [false, true]);
});

Deno.test("load resolves when its request fails, which is reported once", async () => {
    const { errors, lookup, requests } = held();
    const failure = new Error("offline");
    const load = lookup.load(["9", "10"]);
    await settle();

    requests[0]?.reject(failure);
    await load;

    assertEquals(errors, [failure]);
});

Deno.test("load resolves for an id the server doesn't send, which is then missing", async () => {
    const { lookup, store } = setup(() => []);

    await lookup.load(["9"]);

    assertEquals(store.missing("9"), true);
});

Deno.test("a saved copy is asked for once more by a load, not a want, and replaced", async () => {
    const { calls, lookup, store } = setup((ids) =>
        ids.map((id) => status({ id, content: "new" }))
    );
    store.addStatus(status({ id: "9", content: "old" }));

    lookup.recheck(["9"]);
    lookup.want("9");
    await settle();
    const before = calls.length;
    await lookup.load(["9"]);
    await lookup.load(["9"]);
    await settle();

    assertEquals(before, 0);
    assertEquals(calls, [["9"]]);
    assertEquals(store.status("9")?.content, "new");
});

Deno.test("a load asks for a saved copy without waiting for it", async () => {
    const { calls, lookup, store } = held();
    store.addStatus(status({ id: "9" }));
    lookup.recheck(["9"]);

    await lookup.load(["9"]);
    await settle();

    assertEquals(calls, [["9"]]);
});

Deno.test("a status deleted while it is fetched doesn't come back", async () => {
    const { lookup, requests, store } = held();
    store.addStatus(status({ id: "9" }));
    lookup.recheck(["9"]);
    void lookup.load(["9"]);
    await settle();

    store.removeStatus("9");
    requests[0]?.resolve([status({ id: "9" })]);
    await settle();

    assertEquals(store.status("9"), undefined);
    assertEquals(store.missing("9"), true);
});

Deno.test("a saved copy that the server no longer has leaves the store", async () => {
    const { lookup, store } = setup(() => []);
    store.addStatus(status({ id: "9" }));

    lookup.recheck(["9"]);
    await lookup.load(["9"]);
    await settle();

    assertEquals(store.status("9"), undefined);
    assertEquals(store.missing("9"), true);
});

Deno.test("a saved copy stays when its request fails, and isn't asked for again", async () => {
    const { calls, errors, lookup, requests, store } = held();
    store.addStatus(status({ id: "9" }));
    lookup.recheck(["9"]);
    const load = lookup.load(["9"]);
    await settle();

    requests[0]?.reject(new Error("offline"));
    await load;
    await settle();
    await lookup.load(["9"]);
    await settle();

    assertEquals([calls.length, errors.length], [1, 1]);
    assertEquals(store.status("9")?.id, "9");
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

Deno.test("a store with a lookup lists a reply once its parent is fetched", async () => {
    const calls: (readonly string[])[] = [];
    const getMany = (ids: readonly string[]) => {
        calls.push(ids);

        return Promise.resolve(ids.map((id) => status({ id })));
    };
    const { store } = storeWithLookup({ getMany }, () => {});
    const feed = store.feed(
        "home",
        () => Promise.resolve([status({ id: "2", in_reply_to_id: "1" })]),
    );

    await feed.loadNewest();

    assertEquals(calls, [["1"]]);
    assertEquals(store.status("1")?.id, "1");
    assertEquals(feed.ids, ["2"]);
});

Deno.test("a failed request can be made again, for all that failed", async () => {
    const store = new Store();
    const requests: (readonly string[])[] = [];
    let again: (() => Promise<void>) | undefined;
    const lookup = new StatusLookup(store, (ids) => {
        requests.push(ids);

        return requests.length > 2
            ? Promise.resolve(ids.map((id) => status({ id })))
            : Promise.reject(new Error("offline"));
    }, (_, retry) => again = retry);
    await lookup.load(["1"]);
    await lookup.load(["2"]);

    await again?.();

    assertEquals(requests.at(-1), ["1", "2"]);
    assertEquals([store.status("1")?.id, store.status("2")?.id], ["1", "2"]);
});
