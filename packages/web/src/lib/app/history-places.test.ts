import { assertEquals } from "@std/assert";
import { deviceStore } from "../session/stored.ts";
import { loadPlaces, savePlaces } from "./history-places.ts";

Deno.test("the places of the entries still in the history are kept over a reload", () => {
    const values = new Map<string, string>();
    const store = {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => void values.set(key, value),
        removeItem: (key: string) => void values.delete(key),
    };

    savePlaces(store, new Map([["here", 120], ["gone", 40]]), ["here", "new"]);

    assertEquals(loadPlaces(store), new Map([["here", 120]]));
});

Deno.test("blocked storage has no places, and saving to it doesn't throw", () => {
    const blocked = deviceStore(() => {
        throw new DOMException("denied", "SecurityError");
    });

    savePlaces(blocked, new Map([["a", 1]]), ["a"]);

    assertEquals(loadPlaces(blocked), new Map());
});
