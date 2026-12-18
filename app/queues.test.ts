import { assertEquals } from "@std/assert";
import { accountPruneQueue, accountPruneStartQueue } from "./accounts/pruning.ts";
import { createLocalAccount } from "./accounts/testing.ts";
import { mediaPruneQueue, mediaPruneStartQueue } from "./media/pruning.ts";
import { pruneQueue, pruneStartQueue } from "./notes/pruning.ts";
import { cardPruneQueue, cardPruneStartQueue } from "./previews/pruning.ts";
import { fanOutQueue } from "./federation/deliver.ts";
import { resanitiseQueue, resanitiseStartQueue } from "./federation/resanitising.ts";
import { deliveryOf } from "./federation/testing.ts";
import { createTestContext } from "./testing/context.ts";
import { enqueue } from "./jobs/job_queries.ts";
import { queues, tasks } from "./queues.ts";
import { drain } from "./jobs/worker.ts";

Deno.test("each recurring task runs in a queue the worker runs, at its period", () => {
    const periods = Object.fromEntries(tasks.map((task) => [task.queue, task.every]));

    assertEquals(tasks.filter((task) => !Object.hasOwn(queues, task.queue)), []);
    assertEquals(periods, {
        "jobs-cleanup": "hour",
        "delivery-bodies-cleanup": "hour",
        "tombstones-cleanup": "hour",
        "move-subscribers-cleanup": "hour",
        "oauth-cleanup": "hour",
        "idempotency-keys-cleanup": "hour",
        "rate-limits-cleanup": "hour",
        "media-cleanup": "hour",
        [resanitiseStartQueue.name]: "hour",
        "instance-metadata-refresh-start": "hour",
        [pruneStartQueue.name]: "day",
        [accountPruneStartQueue.name]: "day",
        [cardPruneStartQueue.name]: "day",
        [mediaPruneStartQueue.name]: "day",
        announcements: "minute",
        "polls-ended": "minute",
        "scheduled-statuses": "minute",
        trends: "minute",
    });
});

Deno.test("each pass over stored data runs one batch at a time", () => {
    const batches = [
        pruneQueue,
        accountPruneQueue,
        cardPruneQueue,
        mediaPruneQueue,
        resanitiseQueue,
    ];

    assertEquals(batches.map((queue) => queues[queue.name]?.concurrency), [1, 1, 1, 1, 1]);
});

Deno.test("delivered entities are cleaned up every hour", async () => {
    await using test = await createTestContext();
    const queue = "delivery-bodies-cleanup";
    assertEquals(tasks.filter((task) => task.queue === queue), [{ queue, every: "hour" }]);

    await deliveryOf(test.ctx, "b.example", "{}");
    test.clock.advance(test.ctx.settings.deliveryMs);
    await enqueue(test.ctx, { queue, payload: {} });
    await drain(test.ctx, { [queue]: queues[queue] });

    assertEquals(await test.ctx.db.selectFrom("delivery_bodies").selectAll().execute(), []);
});

Deno.test("tombstones are cleaned up every hour", async () => {
    await using test = await createTestContext();
    const queue = "tombstones-cleanup";
    assertEquals(tasks.filter((task) => task.queue === queue), [{ queue, every: "hour" }]);

    await test.ctx.db.insertInto("deleted_entities")
        .values({ id: "n1", type: "Note", deleted_at: test.clock.now() })
        .execute();
    test.clock.advance(30 * 24 * 3_600_000);
    await enqueue(test.ctx, { queue, payload: {} });
    await drain(test.ctx, { [queue]: queues[queue] });

    assertEquals(await test.ctx.db.selectFrom("deleted_entities").selectAll().execute(), []);
});

Deno.test("move subscribers are cleaned up every hour", async () => {
    await using test = await createTestContext();
    const queue = "move-subscribers-cleanup";
    assertEquals(tasks.filter((task) => task.queue === queue), [{ queue, every: "hour" }]);
    assertEquals(queues["move-imports"].concurrency, 2);
    assertEquals(queues["move-imports"].perGroup, 1);

    const account_id = await createLocalAccount(test.ctx, "alice");
    await test.ctx.db.insertInto("move_subscribers")
        .values({ account_id, host: "b.test", remote_id: "bob", created_at: test.clock.now() })
        .execute();
    test.clock.advance(30 * 24 * 3_600_000);
    await enqueue(test.ctx, { queue, payload: {} });
    await drain(test.ctx, { [queue]: queues[queue] });

    assertEquals(await test.ctx.db.selectFrom("move_subscribers").selectAll().execute(), []);
});

Deno.test("instance metadata is refreshed from an hourly start, one fetch per instance at a time", () => {
    const queue = "instance-metadata-refresh-start";

    assertEquals(tasks.filter((task) => task.queue === queue), [{ queue, every: "hour" }]);
    assertEquals(queues["instance-metadata-refresh"].concurrency, 4);
    assertEquals(queues["instance-metadata-refresh"].perGroup, 1);
});

Deno.test("each worker fans out one entity at a time, so they are sent in order", () => {
    assertEquals(queues[fanOutQueue.name].concurrency, 1);
});

Deno.test("stored remote HTML is sanitised again from an hourly start, one job at a time", () => {
    assertEquals(tasks.filter((task) => task.queue === resanitiseStartQueue.name), [
        { queue: resanitiseStartQueue.name, every: "hour" },
    ]);
    assertEquals(queues[resanitiseQueue.name].concurrency, 1);
});

Deno.test("idempotency keys are cleaned up every hour", async () => {
    await using test = await createTestContext();
    const queue = "idempotency-keys-cleanup";
    assertEquals(tasks.filter((task) => task.queue === queue), [{ queue, every: "hour" }]);

    const account_id = await createLocalAccount(test.ctx, "alice");
    const keyAt = (key: string) => ({
        account_id,
        key,
        note_id: "n1",
        scheduled_note_id: null,
        created_at: test.clock.now(),
    });

    await test.ctx.db.insertInto("idempotency_keys").values(keyAt("old")).execute();
    test.clock.advance(3_600_000 - 1);
    await test.ctx.db.insertInto("idempotency_keys").values(keyAt("new")).execute();
    test.clock.advance(1);
    await enqueue(test.ctx, { queue, payload: {} });
    await drain(test.ctx, { [queue]: queues[queue] });

    assertEquals(
        (await test.ctx.db.selectFrom("idempotency_keys").select("key").execute()).map((row) =>
            row.key
        ),
        ["new"],
    );
});
