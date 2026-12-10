import { assertEquals, assertStrictEquals } from "@std/assert";
import { importRunes } from "./runes.ts";

type Fixture = typeof import("./fixture-counter.svelte.ts");

const load = (): Promise<Fixture> =>
    importRunes(import.meta.resolve("./fixture-counter.svelte.ts"));

Deno.test("a module's $state and $derived work, private ones too", async () => {
    const { Counter } = await load();
    const counter = new Counter();

    counter.count = 5;

    assertEquals([counter.count, counter.doubled, counter.next], [5, 10, 6]);
});

Deno.test("a nested rune module is compiled and its type imports leave nothing behind", async () => {
    const { Counter } = await load();
    const counter = new Counter();

    counter.label.text = "hi";

    assertEquals(counter.label.text, "hi");
});

Deno.test("a module is the same one however often it is imported", async () => {
    assertStrictEquals(await load(), await load());
});
