import { assertEquals } from "@std/assert";
import type { ScheduledStatus } from "../../api/mod.ts";
import { mediaAttachment, status } from "../../api/testing.ts";
import type { Reply } from "../../session/testing.ts";
import { draftMedia } from "./attachments.ts";
import { listDrafts } from "./drafts.ts";
import { composer, gate, minutesAhead, type Route } from "./testing.ts";

const statuses = "POST /api/v1/statuses";

const scheduledStatus = (scheduledAt: string): ScheduledStatus => ({
    id: "s1",
    scheduled_at: scheduledAt,
    params: {
        text: "Hi",
        poll: null,
        media_ids: null,
        sensitive: null,
        spoiler_text: null,
        visibility: null,
        in_reply_to_id: null,
        language: null,
        scheduled_at: null,
        idempotency: null,
        with_rate_limit: false,
    },
    media_attachments: [],
});

/** Runs `run` with `fetch` answering 404, as it does for a file that is gone. */
const withMissingFiles = async (run: () => Promise<void>): Promise<void> => {
    const original = globalThis.fetch;
    globalThis.fetch = () => Promise.resolve(new Response("", { status: 404 }));

    try {
        await run();
    } finally {
        globalThis.fetch = original;
    }
};

const bobsMedia = (id: string) =>
    draftMedia(mediaAttachment({ id, url: `https://other.example/${id}.png` }), "2");

Deno.test("a time that is too soon is said so and nothing is posted", async () => {
    using c = await composer({ routes: { [statuses]: { body: status() } } });
    c.state.change({ text: "Hi", scheduledAt: minutesAhead(1) });

    await c.state.post();

    assertEquals(c.messages(), ["Pick a time at least 5 minutes from now."]);
    assertEquals(c.seen, []);
    assertEquals(c.posted, []);
});

Deno.test("media without descriptions is asked about once, and posts the next time", async () => {
    using c = await composer({
        askAlt: true,
        routes: {
            [statuses]: { body: status({ id: "11" }) },
            "PUT /api/v1/media/m1": { body: mediaAttachment() },
        },
    });
    c.state.change({
        text: "Hi",
        media: [draftMedia(mediaAttachment({ description: null }), "1")],
    });

    await c.state.post();

    assertEquals(c.state.askAlt, true);
    assertEquals(c.seen, []);

    await c.state.post();

    assertEquals(c.state.askAlt, false);
    assertEquals(c.posted.map(({ status }) => status.id), ["11"]);
});

Deno.test("media without descriptions isn't asked about unless the composer asks", async () => {
    using c = await composer({
        routes: {
            [statuses]: { body: status() },
            "PUT /api/v1/media/m1": { body: mediaAttachment() },
        },
    });
    c.state.change({
        text: "Hi",
        media: [draftMedia(mediaAttachment({ description: null }), "1")],
    });

    await c.state.post();

    assertEquals(c.state.askAlt, false);
    assertEquals(c.posted.length, 1);
});

Deno.test("media from another account that can't be fetched is left out, and counted", async () => {
    using c = await composer({ routes: { [statuses]: { body: status() } } });
    c.state.change({ text: "Hi", media: [bobsMedia("a"), bobsMedia("b")] });

    await withMissingFiles(() => c.state.post());

    assertEquals(c.messages(), [
        "2 attachments couldn't be moved to this account and were left out.",
    ]);
    assertEquals(c.posted.length, 1);
});

Deno.test("one attachment that can't be moved is counted in the singular", async () => {
    using c = await composer({ routes: { [statuses]: { body: status() } } });
    c.state.change({ text: "Hi", media: [bobsMedia("a")] });

    await withMissingFiles(() => c.state.post());

    assertEquals(c.messages(), [
        "1 attachment couldn't be moved to this account and were left out.",
    ]);
});

Deno.test("a post that fails is said so with the reason, and the draft stays", async () => {
    using c = await composer({
        routes: { [statuses]: { status: 500, body: { error: "Nope" } } },
    });
    c.state.change({ text: "Hi" });

    await c.state.post();

    assertEquals(c.messages(), ["Couldn't post: 500: Nope"]);
    assertEquals(c.state.draft.text, "Hi");
    assertEquals([c.state.posting, c.posted, c.texts], [false, [], []]);
});

Deno.test("a post that is taken starts a new draft for the same target and says who posted it", async () => {
    const reply = status({ id: "12" });
    using c = await composer({
        target: { replyTo: status({ id: "5" }) },
        routes: { [statuses]: { body: reply } },
    });
    const { id } = c.state.draft;
    c.state.change({ text: "Hi", sensitive: true });

    await c.state.post();

    assertEquals(c.posted, [{ status: reply, accountId: "1" }]);
    assertEquals(c.texts, [""]);
    assertEquals([c.state.draft.id, c.state.draft.text, c.state.draft.inReplyToId], [id, "", "5"]);
    assertEquals(listDrafts(c.store, "1"), []);
    assertEquals(c.state.posting, false);
});

Deno.test("a draft with a time is scheduled, not posted", async () => {
    const at = minutesAhead(60);
    using c = await composer({ routes: { [statuses]: { body: scheduledStatus(at) } } });
    c.state.change({ text: "Hi", scheduledAt: at });

    await c.state.post();

    assertEquals(c.scheduled(), 1);
    assertEquals(c.posted, []);
    assertEquals(c.state.draft.text, "");
});

Deno.test("destroying the composer before the post comes back stops onPosted", async () => {
    const held = gate<Reply>();
    const route: Route = () => held.promise;
    using c = await composer({ routes: { [statuses]: route } });
    c.state.change({ text: "Hi" });

    const posting = c.state.post();
    c.state.destroy();
    held.open({ body: status() });
    await posting;

    assertEquals(c.posted, []);
    assertEquals(c.state.draft.text, "");
});

Deno.test("a post that is taken removes the saved draft at once", async () => {
    using c = await composer({ routes: { [statuses]: { body: status() } } });
    c.state.change({ text: "Hi" });
    c.state.flush();
    assertEquals(listDrafts(c.store, "1").map(({ text }) => text), ["Hi"]);

    await c.state.post();

    assertEquals(listDrafts(c.store, "1"), []);
});

Deno.test("a post that is taken refreshes the list of drafts", async () => {
    using c = await composer({ routes: { [statuses]: { body: status() } } });
    c.state.change({ text: "Hi" });
    const before = c.state.draftsVersion;

    await c.state.post();

    assertEquals(c.state.draftsVersion > before, true);
});

Deno.test("media added after the ask is asked about again on the next post", async () => {
    using c = await composer({
        askAlt: true,
        routes: {
            "POST /api/v2/media": { body: mediaAttachment({ id: "m2", description: null }) },
        },
    });
    c.state.change({
        text: "Hi",
        media: [draftMedia(mediaAttachment({ description: null }), "1")],
    });
    await c.state.post();
    c.state.dismissAltAsk();

    await c.state.addFiles([new File([new Uint8Array(1)], "a.png", { type: "image/png" })]);
    await c.state.post();

    assertEquals(c.state.askAlt, true);
    assertEquals(c.seen.map(({ path }) => path), ["/api/v2/media"]);
});

Deno.test("media that can't be moved is gone from the draft when the post fails", async () => {
    using c = await composer({
        routes: { [statuses]: { status: 500, body: { error: "Nope" } } },
    });
    c.state.change({ text: "Hi", media: [bobsMedia("a")] });

    await withMissingFiles(() => c.state.post());

    assertEquals(c.state.draft.media, []);
});
