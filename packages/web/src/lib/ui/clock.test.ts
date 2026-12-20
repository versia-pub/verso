import { assertEquals } from "@std/assert";
import { spy } from "@std/testing/mock";
import { FakeTime } from "@std/testing/time";
import { flushSync } from "svelte";
import { importRunes } from "../testing/runes.ts";

const { clock } = await importRunes<typeof import("./clock.svelte.ts")>(
    import.meta.resolve("./clock.svelte.ts"),
);
const { Cell, observe } = await importRunes<typeof import("../testing/root.svelte.ts")>(
    import.meta.resolve("../testing/root.svelte.ts"),
);

Deno.test("the time moves on every minute while an effect reads it", () => {
    using time = new FakeTime(1000);
    const { seen, stop } = observe(() => clock.now.getTime());
    flushSync();

    time.tick(59_999);
    flushSync();
    const before = [...seen];
    time.tick(1);
    flushSync();
    stop();

    assertEquals(before, [1000]);
    assertEquals(seen, [1000, 61_000]);
});

Deno.test("an effect that runs again within the minute reads the time of the last tick", () => {
    using time = new FakeTime(1000);
    const cell = new Cell(0);
    const { seen, stop } = observe(() => [cell.value, clock.now.getTime()]);
    flushSync();

    time.tick(30_000);
    cell.value = 1;
    flushSync();
    stop();

    assertEquals(seen, [[0, 1000], [1, 1000]]);
});

Deno.test("reading outside an effect gives the current time", () => {
    using time = new FakeTime(1000);
    const { stop } = observe(() => clock.now);
    flushSync();

    time.tick(90_000);
    const read = clock.now.getTime();
    stop();

    assertEquals(read, 91_000);
});

Deno.test("the timer stops once nothing reads the time", async () => {
    using time = new FakeTime(1000);
    using cleared = spy(globalThis, "clearInterval");
    const { stop } = observe(() => clock.now);
    flushSync();

    stop();
    // Svelte lets go of a subscriber in a microtask.
    await Promise.resolve();
    time.tick(0);

    assertEquals(cleared.calls.length, 1);
});
