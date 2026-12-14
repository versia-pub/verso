import { assertEquals, assertStrictEquals } from "@std/assert";
import { importRunes } from "../testing/runes.ts";

const { LoadTask } = await importRunes<typeof import("./task.svelte.ts")>(
    import.meta.resolve("./task.svelte.ts"),
);

/** A task whose calls stay open until the test settles them. */
const setup = () => {
    const calls: PromiseWithResolvers<void>[] = [];
    const task = new LoadTask(() => {
        const done = Promise.withResolvers<void>();
        calls.push(done);

        return done.promise;
    });

    return { task, calls };
};

Deno.test("a task is idle until it runs", () => {
    const { task, calls } = setup();

    assertEquals([task.status, task.error, calls.length], ["idle", undefined, 0]);
});

Deno.test("a task is loading while its call is open, then ready", async () => {
    const { task, calls } = setup();

    const running = task.run();

    assertEquals(task.status, "loading");

    calls[0].resolve();
    await running;

    assertEquals(task.status, "ready");
});

Deno.test("a failed call leaves the error, and running again loads, then a success clears it", async () => {
    const { task, calls } = setup();
    const failure = new Error("down");

    const first = task.run();
    calls[0].reject(failure);
    await first;

    assertEquals(task.status, "failed");
    assertStrictEquals(task.error, failure);

    const second = task.run();

    assertEquals(task.status, "loading");

    calls[1].resolve();
    await second;

    assertEquals([task.status, task.error], ["ready", undefined]);
});

Deno.test("a call that throws before returning a promise fails the task", async () => {
    const task = new LoadTask(() => {
        throw new Error("sync");
    });

    await task.run();

    assertEquals(task.status, "failed");
});

Deno.test("a reload stays ready while it runs, and a failure then fails the task", async () => {
    const { task, calls } = setup();
    const first = task.run();
    calls[0].resolve();
    await first;

    const reload = task.run();

    assertEquals(task.status, "ready");

    calls[1].reject(new Error("down"));
    await reload;

    assertEquals(task.status, "failed");
});

Deno.test("two runs while one is in flight call once and share the promise", async () => {
    const { task, calls } = setup();

    const first = task.run();
    const second = task.run();

    assertStrictEquals(second, first);
    assertEquals(calls.length, 1);

    calls[0].resolve();
    await first;
});

Deno.test("a run after the last one settled calls again", async () => {
    const { task, calls } = setup();
    const first = task.run();
    calls[0].resolve();
    await first;

    const second = task.run();

    assertEquals(calls.length, 2);

    calls[1].resolve();
    await second;
});
