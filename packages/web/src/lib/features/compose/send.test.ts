import { assertEquals, assertRejects } from "@std/assert";
import { createClient, type ScheduledStatus } from "../../api/mod.ts";
import { mediaAttachment, status } from "../../api/testing.ts";
import { draftMedia } from "./attachments.ts";
import { type Draft, emptyDraft } from "./drafts.ts";
import { composeLimits } from "./limits.ts";
import { droppedMessage, sender } from "./send.ts";
import { fakeServer, minutesAhead, type Route } from "./testing.ts";

const statuses = "POST /api/v1/statuses";
const uploadRoute = "POST /api/v2/media";

/** Media that `accountId` uploaded, which has a description. */
const media = (id: string, accountId: string): Draft["media"][number] =>
    draftMedia(
        mediaAttachment({ id, url: `https://other.example/${id}.png`, description: "A photo" }),
        accountId,
    );

/** A `run` for `fields` posted as account `1`, and everything it asked for and reported. */
const setup = (fields: Partial<Draft>, routes: Record<string, Route>) => {
    const server = fakeServer(routes);
    const keys: (string | null)[] = [];
    const rehosted: { media: string[]; dropped: number }[] = [];
    const fetch = (input: URL | string | Request, init?: RequestInit): Promise<Response> => {
        keys.push(new Headers(init?.headers).get("idempotency-key"));

        return server.fetch(input, init);
    };
    const run = sender({ ...emptyDraft("public"), ...fields }, {
        client: createClient("https://social.example", { token: "t", fetch }),
        accountId: "1",
        limits: composeLimits(undefined),
        idempotencyKey: "key-1",
        onRehosted: (draft, dropped) =>
            rehosted.push({ media: draft.media.map(({ id }) => id), dropped }),
    });

    return {
        run,
        rehosted,
        requests: () => server.seen.map(({ method, path }) => `${method} ${path}`),
        /** The idempotency keys of the requests that post. */
        keys: () => keys.filter((key) => key !== null),
        sent: () => server.seen.filter(({ path }) => path === "/api/v1/statuses"),
    };
};

/** Runs `run` with another account's media files answering `status`. */
const withFiles = async (status: number, run: () => Promise<void>): Promise<void> => {
    const original = globalThis.fetch;
    globalThis.fetch = () => Promise.resolve(new Response("x", { status }));

    try {
        await run();
    } finally {
        globalThis.fetch = original;
    }
};

Deno.test("media is described and the draft posted with the idempotency key", async () => {
    const s = setup({ text: "Hi", media: [media("m1", "1")] }, {
        "PUT /api/v1/media/m1": { body: mediaAttachment() },
        [statuses]: { body: status({ id: "11" }) },
    });

    const result = await s.run();

    assertEquals(result.kind === "posted" && result.status.id, "11");
    assertEquals(s.requests(), ["PUT /api/v1/media/m1", statuses]);
    assertEquals(s.keys(), ["key-1"]);
    assertEquals(s.rehosted, []);
});

Deno.test("a draft with a time is scheduled, not posted", async () => {
    const at = minutesAhead(60);
    const scheduled: ScheduledStatus = {
        id: "s1",
        scheduled_at: at,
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
    };
    const s = setup({ text: "Hi", scheduledAt: at }, { [statuses]: { body: scheduled } });

    const result = await s.run();

    assertEquals(result.kind, "scheduled");
    assertEquals(s.keys(), ["key-1"]);
});

Deno.test("media from another account that can't be fetched is left out, and counted", async () => {
    const s = setup({ text: "Hi", media: [media("a", "2"), media("b", "2")] }, {
        [statuses]: { body: status() },
    });

    await withFiles(404, async () => void await s.run());

    assertEquals(s.rehosted, [{ media: [], dropped: 2 }]);
    assertEquals(s.sent().length, 1);
});

Deno.test("attachments that can't be moved are counted in the singular and plural", () => {
    assertEquals(
        droppedMessage(1),
        "1 attachment couldn't be moved to this account and was left out.",
    );
    assertEquals(
        droppedMessage(2),
        "2 attachments couldn't be moved to this account and were left out.",
    );
});

Deno.test("media that can't be moved is gone from the draft when the post fails", async () => {
    const s = setup({ text: "Hi", media: [media("a", "2")] }, {
        [statuses]: { status: 500, body: { error: "Nope" } },
    });

    await withFiles(404, async () => void await assertRejects(s.run, Error, "Nope"));

    assertEquals(s.rehosted, [{ media: [], dropped: 1 }]);
});

Deno.test("a retry after a failed post doesn't upload moved media again", async () => {
    let tries = 0;
    const s = setup({ text: "Hi", media: [media("a", "2")] }, {
        [uploadRoute]: { body: mediaAttachment({ id: "n1" }) },
        "PUT /api/v1/media/n1": { body: mediaAttachment({ id: "n1" }) },
        [statuses]: () =>
            tries++ === 0 ? { status: 500, body: { error: "Nope" } } : { body: status() },
    });

    await withFiles(200, async () => {
        await assertRejects(s.run, Error, "Nope");
        await s.run();
    });

    assertEquals(s.requests().filter((request) => request === uploadRoute).length, 1);
    assertEquals(s.rehosted, [{ media: ["n1"], dropped: 0 }]);
    assertEquals(s.sent().map(({ body }) => JSON.parse(body).media_ids), [["n1"], ["n1"]]);
    assertEquals(s.keys(), ["key-1", "key-1"]);
});

Deno.test("an upload that fails keeps the media, and a retry uploads only that one", async () => {
    let uploads = 0;
    const s = setup({ text: "Hi", media: [media("a", "2"), media("b", "2")] }, {
        [uploadRoute]: () =>
            ++uploads === 2
                ? { status: 500, body: { error: "Full" } }
                : { body: mediaAttachment({ id: `n${uploads}` }) },
        "PUT /api/v1/media/n1": { body: mediaAttachment() },
        "PUT /api/v1/media/n3": { body: mediaAttachment() },
        [statuses]: { body: status() },
    });

    await withFiles(200, async () => {
        await assertRejects(s.run, Error, "Full");
        await s.run();
    });

    assertEquals(uploads, 3);
    assertEquals(s.rehosted, [
        { media: ["n1", "b"], dropped: 0 },
        { media: ["n1", "n3"], dropped: 0 },
    ]);
    assertEquals(s.sent().length, 1);
});

Deno.test("nothing is posted when no media could be moved and there is nothing else", async () => {
    const s = setup({ media: [media("a", "2")] }, {});

    await withFiles(404, async () => {
        await assertRejects(s.run, Error, "nothing is left to post");
        await assertRejects(s.run, Error, "nothing is left to post");
    });

    assertEquals(s.requests(), []);
    assertEquals(s.rehosted, [{ media: [], dropped: 1 }]);
});
