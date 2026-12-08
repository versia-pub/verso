import { assertEquals, assertNotStrictEquals, assertStrictEquals, assertThrows } from "@std/assert";
import { z } from "zod";
import type { KeyValueStore } from "./context.ts";
import { deviceStore, lenientArray, stored } from "./stored.ts";
import { memoryStore } from "./testing.ts";

const Point = z.object({ x: z.number() });
const none = { x: -1 };

/** A `storage` event from `area` about `key`, as a browser sends it. */
const storageEvent = (key: string | null, area: unknown): Event => {
    const event = new Event("storage");
    Object.defineProperty(event, "key", { value: key });
    Object.defineProperty(event, "storageArea", { value: area });

    return event;
};

/** An event target that counts its `storage` listeners. */
const countingTarget = (): EventTarget & { listeners: () => number } => {
    const target = new EventTarget();
    const added = new Set<EventListenerOrEventListenerObject>();
    const add = target.addEventListener.bind(target);
    const remove = target.removeEventListener.bind(target);

    target.addEventListener = (type, listener, options) => {
        if (listener !== null) added.add(listener);
        add(type, listener, options);
    };
    target.removeEventListener = (type, listener, options) => {
        if (listener !== null) added.delete(listener);
        remove(type, listener, options);
    };

    return Object.assign(target, { listeners: () => added.size });
};

Deno.test("a value that is missing, not JSON or not the schema's reads as the fallback", () => {
    for (const raw of [undefined, "{", "", '{"x":"1"}', "null", "[]"]) {
        const store = memoryStore(raw === undefined ? {} : { point: raw });

        assertStrictEquals(stored(store, "point", Point, none).get(), none);
    }
});

Deno.test("a value is saved as JSON and read back", () => {
    const store = memoryStore();
    const point = stored(store, "point", Point, none);

    point.set({ x: 3 });

    assertEquals(store.items.get("point"), '{"x":3}');
    assertEquals(point.get(), { x: 3 });

    point.remove();

    assertEquals(store.items.has("point"), false);
    assertStrictEquals(point.get(), none);
});

Deno.test("the same stored text gives the same object, and new text a new one", () => {
    const store = memoryStore({ point: '{"x":1}' });
    const point = stored(store, "point", Point, none);
    const first = point.get();

    assertStrictEquals(point.get(), first);

    store.setItem("point", '{"x":2}');

    assertNotStrictEquals(point.get(), first);
    assertEquals(point.get(), { x: 2 });
});

Deno.test("a value changed through another handle is read as the new one", () => {
    const store = memoryStore();
    const one = stored(store, "point", Point, none);
    const two = stored(store, "point", Point, none);

    one.set({ x: 1 });
    assertEquals(two.get(), { x: 1 });
});

Deno.test("lenientArray drops the entries that fail, and a non-list gives the fallback", () => {
    const store = memoryStore({ list: '[{"x":1},{"x":"2"},3,null,{"x":4}]' });
    const list = stored(store, "list", lenientArray(Point), []);

    assertEquals(list.get(), [{ x: 1 }, { x: 4 }]);

    for (const raw of ['{"x":1}', "3", "{", "null"]) {
        store.setItem("list", raw);
        assertEquals(list.get(), []);
    }
});

Deno.test("set throws when the storage does, and tells no one", () => {
    const store: KeyValueStore = {
        ...memoryStore(),
        setItem: () => {
            throw new DOMException("full", "QuotaExceededError");
        },
    };
    const point = stored(store, "point", Point, none, { events: new EventTarget() });
    let calls = 0;
    point.listen(() => calls++);

    assertThrows(() => point.set({ x: 1 }), DOMException);
    assertEquals(calls, 0);
});

Deno.test("a change through one handle tells the listeners of every handle on that key", () => {
    const store = memoryStore();
    const events = new EventTarget();
    const one = stored(store, "point", Point, none, { events });
    const two = stored(store, "point", Point, none, { events });
    const other = stored(store, "other", Point, none, { events });
    const elsewhere = stored(memoryStore(), "point", Point, none, { events });
    const calls = { one: 0, two: 0, other: 0, elsewhere: 0 };
    one.listen(() => calls.one++);
    two.listen(() => calls.two++);
    other.listen(() => calls.other++);
    elsewhere.listen(() => calls.elsewhere++);

    one.set({ x: 1 });
    assertEquals(calls, { one: 1, two: 1, other: 0, elsewhere: 0 });

    two.remove();
    assertEquals(calls, { one: 2, two: 2, other: 0, elsewhere: 0 });
});

Deno.test("a storage event for the key or for a clear tells the listeners, others don't", () => {
    const store = memoryStore();
    const events = new EventTarget();
    const point = stored(store, "point", Point, none, { events });
    const twin = stored(store, "point", Point, none, { events });
    let calls = 0;
    let twinCalls = 0;
    point.listen(() => calls++);
    twin.listen(() => twinCalls++);

    events.dispatchEvent(storageEvent("point", store));
    assertEquals([calls, twinCalls], [1, 1]);

    events.dispatchEvent(storageEvent(null, store));
    assertEquals([calls, twinCalls], [2, 2]);

    events.dispatchEvent(storageEvent("other", store));
    events.dispatchEvent(storageEvent("point", memoryStore()));
    events.dispatchEvent(new Event("storage"));
    assertEquals([calls, twinCalls], [2, 2]);
});

Deno.test("unsubscribing stops same-tab and storage notifications", () => {
    const store = memoryStore();
    const events = new EventTarget();
    const point = stored(store, "point", Point, none, { events });
    let calls = 0;
    const stop = point.listen(() => calls++);

    stop();
    stop();
    point.set({ x: 1 });
    events.dispatchEvent(storageEvent("point", store));

    assertEquals(calls, 0);
});

Deno.test("a function listening twice is told twice, and one stop takes away only one", () => {
    const store = memoryStore();
    const point = stored(store, "point", Point, none, { events: new EventTarget() });
    let calls = 0;
    const onChange = () => calls++;
    const stop = point.listen(onChange);
    point.listen(onChange);

    stop();
    point.set({ x: 1 });

    assertEquals(calls, 1);
});

Deno.test("a listener added while others are told hears only the next change", () => {
    for (const change of ["set", "storage"] as const) {
        const store = memoryStore();
        const events = new EventTarget();
        const point = stored(store, "point", Point, none, { events });
        let late = 0;
        point.listen(() => point.listen(() => late++));

        if (change === "set") point.set({ x: 1 });
        else events.dispatchEvent(storageEvent("point", store));

        assertEquals(late, 0, change);
    }
});

Deno.test("the storage listener is there only while something listens", () => {
    const store = memoryStore();
    const events = countingTarget();
    const point = stored(store, "point", Point, none, { events });

    assertEquals(events.listeners(), 0);

    const first = point.listen(() => {});
    const second = point.listen(() => {});
    assertEquals(events.listeners(), 1);

    first();
    assertEquals(events.listeners(), 1);

    second();
    assertEquals(events.listeners(), 0);

    point.listen(() => {})();
    assertEquals(events.listeners(), 0);
});

Deno.test("a blocked storage gives a store that throws on every use", () => {
    const store = memoryStore();
    assertEquals(deviceStore(() => store), store);

    const blocked = deviceStore(() => {
        throw new DOMException("denied", "SecurityError");
    });
    assertThrows(() => blocked.getItem("a"), DOMException);
    assertThrows(() => blocked.setItem("a", "b"), DOMException);
    assertThrows(() => blocked.removeItem("a"), DOMException);
    assertThrows(() => stored(blocked, "a", Point, none).get(), DOMException);
});
