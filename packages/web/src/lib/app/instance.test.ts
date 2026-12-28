import { assertEquals, assertStrictEquals } from "@std/assert";
import type { Instance } from "../api/mod.ts";
import { importRunes } from "../testing/runes.ts";

const { InstanceState } = await importRunes<typeof import("./instance.svelte.ts")>(
    import.meta.resolve("./instance.svelte.ts"),
);

const saved = { title: "Saved" } as unknown as Instance;
const served = { title: "Served" } as unknown as Instance;

Deno.test("a saved instance is shown, unconfirmed, until a load works", async () => {
    const instance = new InstanceState(() => Promise.resolve(served));

    instance.seed(saved);
    const before = [instance.current, instance.confirmed];
    await instance.load();

    assertEquals(before, [saved, false]);
    assertStrictEquals(instance.current, served);
    assertEquals([instance.confirmed, instance.error], [true, undefined]);
});

Deno.test("a failed load keeps the saved instance and says why, until one works", async () => {
    let fail = true;
    const instance = new InstanceState(() =>
        fail ? Promise.reject(new Error("down")) : Promise.resolve(served)
    );
    instance.seed(saved);

    await instance.load();
    const failed = [instance.current, instance.confirmed, instance.error];
    fail = false;
    await instance.load();

    assertEquals(failed, [saved, false, "Couldn't load the server's details."]);
    assertEquals([instance.current, instance.confirmed, instance.error], [served, true, undefined]);
});

Deno.test("a load while one is running joins it", async () => {
    let asked = 0;
    const instance = new InstanceState(() => {
        asked++;

        return Promise.resolve(served);
    });

    await Promise.all([instance.load(), instance.load()]);

    assertEquals(asked, 1);
});

Deno.test("seeding doesn't replace what the server said", async () => {
    const instance = new InstanceState(() => Promise.resolve(served));
    await instance.load();

    instance.seed(saved);

    assertStrictEquals(instance.current, served);
});
