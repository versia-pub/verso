import { assertEquals } from "@std/assert";
import { z } from "zod";
import { createTestContext } from "../testing/context.ts";
import { defineQueue } from "./define_queue.ts";
import { enqueue, enqueueAll } from "./job_queries.ts";
import { drain } from "./worker.ts";

const open = () => createTestContext();

Deno.test("a payload that doesn't parse fails its job for good, without running the handler", async () => {
    await using test = await open();
    let runs = 0;
    const queue = defineQueue({
        name: "parsed",
        payload: z.object({ n: z.number() }),
        concurrency: 1,
        handler: () => {
            runs++;
            return Promise.resolve();
        },
    });

    await test.ctx.db.insertInto("jobs").values({
        id: "j1",
        queue: "parsed",
        payload: { n: "one" },
        run_at: test.clock.now(),
        attempts: 0,
        max_attempts: 5,
        created_at: test.clock.now(),
    }).execute();
    const ran = await drain(test.ctx, { parsed: queue });
    const row = await test.ctx.db.selectFrom("jobs").selectAll().executeTakeFirstOrThrow();

    assertEquals(ran, 1);
    assertEquals(runs, 0);
    assertEquals(row.attempts, row.max_attempts);
    assertEquals(await drain(test.ctx, { parsed: queue }), 0);
});

Deno.test("the handler gets the payload as the schema outputs it, and the job", async () => {
    await using test = await open();
    const got: unknown[] = [];
    const queue = defineQueue({
        name: "dated",
        payload: z.object({ at: z.iso.datetime().transform((at) => new Date(at)) }),
        concurrency: 1,
        handler: (_ctx, payload, job) => {
            got.push([payload.at, job.id]);
            return Promise.resolve();
        },
    });

    const id = await queue.enqueue(test.ctx, { at: "2026-01-02T03:04:05.000Z" });
    await drain(test.ctx, { dated: queue });

    assertEquals(got, [[new Date("2026-01-02T03:04:05.000Z"), id]]);
});

Deno.test("a queue without a payload schema runs its handler with an empty payload", async () => {
    await using test = await open();
    const got: unknown[] = [];
    const queue = defineQueue({
        name: "stale",
        concurrency: 1,
        handler: (_ctx, payload) => {
            got.push(payload);
            return Promise.resolve();
        },
    });

    await enqueue(test.ctx, { queue: "stale", payload: { left: "over" } });
    await drain(test.ctx, { stale: queue });

    assertEquals(got, [{}]);
});

Deno.test("enqueue writes a job of the queue with its payload and options", async () => {
    await using test = await open();
    const queue = defineQueue({
        name: "sent",
        payload: z.object({ n: z.number() }),
        concurrency: 1,
        handler: () => Promise.resolve(),
    });

    await queue.enqueue(test.ctx, { n: 1 }, { dedupeKey: "k", group: "g" });

    const rows = await test.ctx.db.selectFrom("jobs").selectAll().execute();
    assertEquals(
        rows.map((row) => [row.queue, row.payload, row.dedupe_key, row.group_key]),
        [["sent", { n: 1 }, "k", "g"]],
    );
});

Deno.test("job makes a new job that enqueueAll queues", async () => {
    await using test = await open();
    const queue = defineQueue({
        name: "batched",
        payload: z.object({ n: z.number() }),
        concurrency: 1,
        handler: () => Promise.resolve(),
    });

    const job = queue.job({ n: 2 }, { group: "g" });
    await enqueueAll(test.ctx, [job, queue.job({ n: 3 })]);

    assertEquals(job, { queue: "batched", payload: { n: 2 }, group: "g" });
    const rows = await test.ctx.db.selectFrom("jobs").select(["payload", "group_key"])
        .orderBy("payload").execute();
    assertEquals(rows.map((row) => [row.payload, row.group_key]), [
        [{ n: 2 }, "g"],
        [{ n: 3 }, null],
    ]);
});

Deno.test("a queue without a payload schema queues and runs jobs with an empty payload", async () => {
    await using test = await open();
    let runs = 0;
    const queue = defineQueue({
        name: "plain",
        concurrency: 1,
        handler: () => {
            runs++;
            return Promise.resolve();
        },
    });

    await queue.enqueue(test.ctx, {});
    const row = await test.ctx.db.selectFrom("jobs").select("payload").executeTakeFirstOrThrow();
    await drain(test.ctx, { plain: queue });

    assertEquals(row.payload, {});
    assertEquals(runs, 1);
});

Deno.test("the name, period and limits of a definition are those of the queue", () => {
    const queue = defineQueue({
        name: "limited",
        every: "hour",
        concurrency: 3,
        perGroup: 2,
        leaseMs: 5000,
        handler: () => Promise.resolve(),
    });

    assertEquals(
        [queue.name, queue.every, queue.concurrency, queue.perGroup, queue.leaseMs],
        ["limited", "hour", 3, 2, 5000],
    );
});
