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

const loadOuter = () =>
    importRunes<typeof import("./fixture-outer.ts")>(import.meta.resolve("./fixture-outer.ts"));

Deno.test("a plain module that imports a rune module is compiled with it", async () => {
    const { labelled } = await importRunes<typeof import("./fixture-plain.ts")>(
        import.meta.resolve("./fixture-plain.ts"),
    );

    assertEquals(labelled("hi").text, "hi");
});

Deno.test("a plain module that reaches a rune module through another plain one is compiled", async () => {
    const { labelled } = await loadOuter();

    assertEquals(labelled("hi").text, "hi");
});

Deno.test("a plain module that only imports types stays the real file", async () => {
    const { where } = await loadOuter();

    assertEquals(where, import.meta.resolve("./fixture-types.ts"));
});

Deno.test("plain modules in an import cycle that reaches no runes stay the real files", async () => {
    const { both, where, Label } = await importRunes<typeof import("./fixture-cycle.ts")>(
        import.meta.resolve("./fixture-cycle.ts"),
    );

    assertEquals(both(), "pingpong");
    assertEquals(where, import.meta.resolve("./fixture-ping.ts"));
    assertEquals(new Label().text, "");
});

Deno.test("a plain module can import packages and node: modules beside a rune module", async () => {
    const { named } = await importRunes<typeof import("./fixture-bare.ts")>(
        import.meta.resolve("./fixture-bare.ts"),
    );

    assertEquals(named("/a/b/name.txt"), "name.txt");
});

Deno.test("a plain module that re-exports a rune module shares its class", async () => {
    const { Label } = await importRunes<typeof import("./fixture-reexport.ts")>(
        import.meta.resolve("./fixture-reexport.ts"),
    );
    const direct = await importRunes<typeof import("./fixture-label.svelte.ts")>(
        import.meta.resolve("./fixture-label.svelte.ts"),
    );

    assertStrictEquals(Label, direct.Label);
});
