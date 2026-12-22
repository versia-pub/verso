import { assertEquals } from "@std/assert";
import type { Status } from "../api/mod.ts";
import { mediaAttachment, status } from "../api/testing.ts";
import { settle } from "../live/testing.ts";
import { by, post, setup, tries } from "./testing.ts";

/** A preview that replies to `5`, with a spoiler and two attachments. */
const preview = by("1", {
    id: "pending:a",
    in_reply_to_id: "5",
    spoiler_text: "Food",
    media_attachments: [mediaAttachment({ id: "m1" }), mediaAttachment({ id: "m2" })],
});

/** The status the server makes of `preview`. */
const real: Status = { ...preview, id: "11" };

Deno.test("a status that looks like a post being sent is held until it settles", async () => {
    using s = await setup();
    const a = tries();
    s.outbox.send(post("a", { status: preview }), a.run);
    let released = false;

    const held = s.outbox.delay(real);
    held?.then(() => released = true);
    await settle();
    const before = released;
    await a.succeed(real);

    assertEquals([held !== undefined, before, released], [true, false, true]);
    assertEquals(s.outbox.delay(real), undefined);
});

Deno.test("a status that differs from the post being sent isn't held", async () => {
    using s = await setup();
    s.outbox.send(post("a", { status: preview }), tries().run);
    const [first, second] = real.media_attachments;

    const others: Status[] = [
        { ...real, reblog: status() as Status["reblog"] },
        { ...real, account: { ...real.account, id: "2" } },
        { ...real, in_reply_to_id: null },
        { ...real, visibility: "private" },
        { ...real, spoiler_text: "" },
        { ...real, media_attachments: [second, first].flatMap((item) => item ?? []) },
        { ...real, media_attachments: [first].flatMap((item) => item ?? []) },
    ];

    assertEquals(others.map((other) => s.outbox.delay(other)), others.map(() => undefined));
});

Deno.test("a scheduled or failed post holds nothing back", async () => {
    using s = await setup();
    const failed = tries();
    s.outbox.send(post("a", { status: preview, scheduled: true }), tries().run);
    s.outbox.send(post("b", { status: preview }), failed.run);
    await failed.fail();

    assertEquals(s.outbox.delay(real), undefined);
});

Deno.test("with two similar posts in flight, a status waits for both", async () => {
    using s = await setup();
    const first = tries();
    const second = tries();
    s.outbox.send(post("a", { status: preview }), first.run);
    s.outbox.send(post("b", { status: preview }), second.run);
    let released = false;

    s.outbox.delay(real)?.then(() => released = true);
    await first.succeed(real);
    const between = released;
    await second.fail();

    assertEquals([between, released], [false, true]);
});

Deno.test("a status is let go after ten seconds though the post hasn't settled", async () => {
    using s = await setup();
    s.outbox.send(post("a", { status: preview }), tries().run);
    let released = false;

    s.outbox.delay(real)?.then(() => released = true);
    await settle();
    const before = released;
    s.holds[0]?.end();
    await settle();

    assertEquals([before, released, s.holds[0]?.ms], [false, true, 10_000]);
    assertEquals(s.rows(), ["a:posting"]);
});

Deno.test("a status held during a retry waits for the second try", async () => {
    using s = await setup();
    const a = tries();
    s.outbox.send(post("a", { status: preview }), a.run);
    await a.fail();
    s.outbox.retry("a");
    let released = false;

    s.outbox.delay(real)?.then(() => released = true);
    await settle();
    const before = released;
    await a.succeed(real);

    assertEquals([before, released], [false, true]);
});

Deno.test("a revised post is matched by its new media and opens its new target", async () => {
    using s = await setup();
    const a = tries();
    s.outbox.send(post("a", { status: preview }), a.run);
    const moved = { ...preview, media_attachments: [mediaAttachment({ id: "n1" })] };

    s.outbox.revise("a", { status: moved, target: { text: "moved" } });
    s.outbox.revise("nope", { status: moved, target: {} });

    assertEquals(s.outbox.delay(real), undefined);
    assertEquals(s.outbox.delay({ ...moved, id: "11" }) !== undefined, true);
    await a.fail();
    s.outbox.edit("a");
    assertEquals(s.opened, [{ text: "moved", draftId: "a", accountId: "1" }]);
});
