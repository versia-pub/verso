import { assertEquals, assertRejects } from "@std/assert";
import { ServiceUnavailable } from "../kernel/errors.ts";
import { createLocalAccount } from "../accounts/testing.ts";
import { tokenFor } from "../auth/testing.ts";
import { defaultSettings } from "../instances/testing.ts";
import { createTestApp } from "../testing/app.ts";
import { createTestContext } from "../testing/context.ts";
import { claim, record, release } from "./idempotency.ts";
import { removeNote } from "./removal.ts";
import { noteRoutes } from "./routes.ts";

const minute = 60_000;
const hour = 60 * minute;

/** alice and bob, local users. */
const open = async () => {
    const test = await createTestContext();
    const app = createTestApp(test.ctx, noteRoutes(defaultSettings().limits), {
        checkResponses: true,
    });
    for (const id of ["alice", "bob"]) await createLocalAccount(test.ctx, id);

    /** Posts a status as `as` with the `Idempotency-Key` `key`, if there is one. */
    const post = async (key: string | undefined, body: Record<string, unknown>, as = "alice") => {
        const headers: Record<string, string> = {
            authorization: `Bearer ${await tokenFor(test.ctx, as)}`,
            "content-type": "application/json",
        };
        if (key !== undefined) headers["idempotency-key"] = key;
        const response = await app.request("/api/v1/statuses", {
            method: "POST",
            headers,
            body: JSON.stringify(body),
        });

        return { status: response.status, body: await response.json() };
    };

    /** The ids of every status, oldest first. */
    const noteIds = async () =>
        (await test.ctx.db.selectFrom("notes").select("id").orderBy("id").execute())
            .map((row) => row.id);

    /** The time `ms` from now. */
    const inMs = (ms: number) => new Date(test.clock.now().getTime() + ms).toISOString();

    return { ...test, post, noteIds, inMs };
};

Deno.test("a repeat with the same key gives the status it posted, without posting again", async () => {
    await using test = await open();

    const first = await test.post("k1", { status: "Once" });
    test.clock.advance(minute);
    const second = await test.post("k1", { status: "Once" });

    assertEquals(first.status, 200);
    assertEquals(second, first);
    assertEquals(await test.noteIds(), [first.body.id]);
});

Deno.test("a repeat gives the scheduled status it made, without scheduling again", async () => {
    await using test = await open();
    const body = { status: "Later", scheduled_at: test.inMs(2 * hour) };

    const first = await test.post("k1", body);
    const second = await test.post("k1", body);

    assertEquals(first.status, 200);
    assertEquals(second, first);
    assertEquals(
        (await test.ctx.db.selectFrom("scheduled_notes").select("id").execute()).map((row) =>
            row.id
        ),
        [first.body.id],
    );
});

Deno.test("another key, another account, or no key posts anew", async () => {
    await using test = await open();

    const first = await test.post("k1", { status: "One" });
    const otherKey = await test.post("k2", { status: "Two" });
    const otherAccount = await test.post("k1", { status: "Three" }, "bob");
    const noKey = await test.post(undefined, { status: "Four" });
    const noKeyAgain = await test.post(undefined, { status: "Four" });

    const ids = [first, otherKey, otherAccount, noKey, noKeyAgain].map((reply) => reply.body.id);
    assertEquals(new Set(ids).size, 5);
    assertEquals((await test.noteIds()).length, 5);
});

Deno.test("an empty key is no key", async () => {
    await using test = await open();

    const first = await test.post("", { status: "Same" });
    const second = await test.post("", { status: "Same" });

    assertEquals(first.status, 200);
    assertEquals(second.status, 200);
    assertEquals((await test.noteIds()).length, 2);
});

Deno.test("a key is forgotten after an hour", async () => {
    await using test = await open();

    const first = await test.post("k1", { status: "Once" });
    test.clock.advance(hour - 1);
    const within = await test.post("k1", { status: "Once" });
    test.clock.advance(1);
    const after = await test.post("k1", { status: "Once" });

    assertEquals(within.body.id, first.body.id);
    assertEquals(after.status, 200);
    assertEquals(after.body.id === first.body.id, false);
    assertEquals((await test.noteIds()).length, 2);
});

Deno.test("a repeat while the first request runs is a 503, until the claim is 5 minutes old", async () => {
    await using test = await open();
    // Held by a request that is still running.
    await claim(test.ctx, "alice", "k1");

    test.clock.advance(5 * minute - 1);
    const running = await test.post("k1", { status: "Once" });
    test.clock.advance(1);
    const abandoned = await test.post("k1", { status: "Once" });

    assertEquals(running.status, 503);
    assertEquals(
        running.body.error,
        "There was a temporary problem serving your request, please try again",
    );
    assertEquals(abandoned.status, 200);
    assertEquals(await test.noteIds(), [abandoned.body.id]);
});

Deno.test("a claim abandoned and replaced can't record onto or release its replacement", async () => {
    await using test = await open();
    const abandoned = await claim(test.ctx, "alice", "k1");
    test.clock.advance(5 * minute);
    const replacement = await claim(test.ctx, "alice", "k1");

    const recording = record(test.ctx, "alice", abandoned, { note_id: "n1" });
    await assertRejects(() => recording, ServiceUnavailable);
    await release(test.ctx, "alice", abandoned);
    const repeat = await claim(test.ctx, "alice", "k1");

    assertEquals(replacement.earlier, undefined);
    assertEquals(repeat.earlier, { kind: "running" });
});

Deno.test("a scheduled status is remembered for the hour, and a recorded claim isn't released", async () => {
    await using test = await open();
    const body = { status: "Later", scheduled_at: test.inMs(2 * hour) };

    const postedAt = test.clock.now();

    const first = await test.post("k1", body);
    test.clock.advance(10 * minute);
    const recorded = await claim(test.ctx, "alice", "k1");
    await release(test.ctx, "alice", { key: recorded.key, claimedAt: postedAt });
    const second = await test.post("k1", body);

    assertEquals(recorded.earlier, { kind: "scheduled", id: first.body.id });
    assertEquals(second, first);
});

Deno.test("a request that fails gives up its key, so a retry posts", async () => {
    await using test = await open();

    const later = test.inMs(2 * hour);

    const missingParent = await test.post("k1", { status: "Reply", in_reply_to_id: "nothing" });
    const missingQuote = await test.post("k2", { status: "Quote", quoted_status_id: "nothing" });
    const missingScheduledParent = await test.post("k3", {
        status: "Later",
        in_reply_to_id: "nothing",
        scheduled_at: later,
    });
    const retries = await Promise.all(
        ["k1", "k2"].map((key) => test.post(key, { status: "Retry" })),
    );
    const scheduledRetry = await test.post("k3", { status: "Later", scheduled_at: later });

    assertEquals(
        [missingParent.status, missingQuote.status, missingScheduledParent.status],
        [404, 404, 404],
    );
    assertEquals(retries.map((retry) => retry.status), [200, 200]);
    assertEquals(scheduledRetry.status, 200);
    assertEquals((await test.noteIds()).length, 2);
});

Deno.test("a repeat is missing if the status it posted is gone", async () => {
    await using test = await open();

    const first = await test.post("k1", { status: "Once" });
    await removeNote(test.ctx, first.body.id);
    const second = await test.post("k1", { status: "Once" });

    assertEquals(second.status, 404);
    assertEquals(await test.noteIds(), []);
});

Deno.test("a repeat is missing if the scheduled status it made is gone", async () => {
    await using test = await open();
    const body = { status: "Later", scheduled_at: test.inMs(2 * hour) };

    const first = await test.post("k1", body);
    await test.ctx.db.deleteFrom("scheduled_notes").where("id", "=", first.body.id).execute();
    const second = await test.post("k1", body);

    assertEquals(second.status, 404);
});
