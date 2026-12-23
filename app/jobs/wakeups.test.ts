import { assertEquals, assertRejects } from "@std/assert";
import { testDatabaseKind } from "../db/testing.ts";
import { createTestContext } from "../testing/context.ts";
import { delay, until } from "../testing/waiting.ts";
import { enqueue, enqueueAll } from "./job_queries.ts";
import { hearJobWakeups } from "./wakeups.ts";
import { work } from "./worker.ts";

Deno.test("a wakeup starts an idle queue's new job before the next poll", async () => {
    await using test = await createTestContext();

    const ctx = test.ctx;
    const wakeups = new EventTarget();
    const stopping = new AbortController();
    let ran = false;

    const done = work(
        ctx,
        { deliver: { handler: () => Promise.resolve(void (ran = true)), concurrency: 1 } },
        {
            worker: "w1",
            pollMs: 60_000,
            signal: stopping.signal,
            wakeups,
        },
    );

    await delay(50);
    await enqueue(ctx, { queue: "deliver", payload: {} });
    wakeups.dispatchEvent(new Event("deliver"));

    await until(() => ran);

    stopping.abort();
    await done;

    assertEquals(ran, true);
});

Deno.test("enqueueing wakes each queue that got a job once, when its transaction commits", async () => {
    await using test = await createTestContext();

    const ctx = test.ctx;
    await enqueue(ctx, { queue: "other", payload: {}, dedupeKey: "queued" });

    await using wakeups = hearJobWakeups(ctx);
    const heard: string[] = [];
    for (const queue of ["deliver", "fetch", "other", "push"]) {
        wakeups.addEventListener(queue, () => heard.push(queue));
    }

    await assertRejects(() =>
        ctx.transaction(async (tx) => {
            await enqueue(tx, { queue: "deliver", payload: {} });
            throw new Error("rolled back");
        })
    );

    await ctx.transaction(async (tx) => {
        await enqueue(tx, { queue: "push", payload: {} });
        await enqueue(tx, { queue: "other", payload: {}, dedupeKey: "queued" });
        await enqueueAll(tx, [
            { queue: "deliver", payload: { n: 1 } },
            { queue: "fetch", payload: {} },
            { queue: "deliver", payload: { n: 2 }, wake: false },
            { queue: "other", payload: {}, dedupeKey: "queued" },
        ]);

        assertEquals(heard, []);
    });

    assertEquals(heard.toSorted(), ["deliver", "fetch", "push"]);

    await wakeups[Symbol.asyncDispose]();
    await enqueue(ctx, { queue: "deliver", payload: {} });

    assertEquals(heard.length, 3);
});

Deno.test("jobs that ask not to wake workers wake them on SQLite only", async () => {
    await using test = await createTestContext();

    await using wakeups = hearJobWakeups(test.ctx);
    let heard = 0;
    wakeups.addEventListener("quiet", () => heard++);

    await enqueue(test.ctx, { queue: "quiet", payload: {}, wake: false });
    await enqueueAll(test.ctx, [{ queue: "quiet", payload: {}, wake: false }]);

    assertEquals(heard, testDatabaseKind === "sqlite" ? 2 : 0);
});
