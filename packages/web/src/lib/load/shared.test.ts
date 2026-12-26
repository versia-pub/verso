import { assertEquals, assertRejects, assertStrictEquals } from "@std/assert";
import { shared } from "./shared.ts";

Deno.test("a load that succeeds is made once", async () => {
    let calls = 0;
    const load = shared(() => Promise.resolve(++calls));

    await load();
    const again = await load();

    assertEquals([again, calls], [1, 1]);
});

Deno.test("calls made before the load settles share it", async () => {
    let calls = 0;
    const load = shared(() => Promise.resolve(++calls));

    const first = load();
    const second = load();

    assertStrictEquals(first, second);
    assertEquals([await second, calls], [1, 1]);
});

Deno.test("a failed load is tried again", async () => {
    let calls = 0;
    const load = shared(() =>
        ++calls === 1 ? Promise.reject(new Error("offline")) : Promise.resolve(calls)
    );

    await assertRejects(load, Error, "offline");

    assertEquals(await load(), 2);
});
