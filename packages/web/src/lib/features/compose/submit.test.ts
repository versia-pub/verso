import { assertEquals } from "@std/assert";
import { status } from "../../api/testing.ts";
import type { ScheduledStatus, StatusCreate } from "../../api/mod.ts";
import { type Draft, emptyDraft } from "./drafts.ts";
import { composeLimits } from "./limits.ts";
import { canSubmit, submit, type SubmitApi, toStatusDraft } from "./submit.ts";

const draft = (fields: Partial<Draft> = {}): Draft => ({
    ...emptyDraft("unlisted"),
    text: "Hello",
    ...fields,
});

const media = (id: string) => ({
    id,
    description: "",
    previewUrl: null,
    type: "image",
    url: "",
    accountId: "1",
    focus: null,
});

Deno.test("a plain draft is sent as Markdown with what it has to say", () => {
    assertEquals(toStatusDraft(draft()), {
        status: "Hello",
        content_type: "text/markdown",
        visibility: "unlisted",
        media_ids: [],
    });
});

Deno.test("Markdown mode sends Markdown too", () => {
    assertEquals(toStatusDraft(draft({ markdownMode: true })).content_type, "text/markdown");
});

Deno.test("what a draft sets is sent, with its media in order", () => {
    const body = toStatusDraft(draft({
        spoiler: "Spoilers",
        sensitive: true,
        language: "fr",
        inReplyToId: "5",
        quotedStatusId: "6",
        media: [media("b"), media("a")],
    }));

    assertEquals(body, {
        status: "Hello",
        content_type: "text/markdown",
        visibility: "unlisted",
        media_ids: ["b", "a"],
        spoiler_text: "Spoilers",
        sensitive: true,
        language: "fr",
        in_reply_to_id: "5",
        quoted_status_id: "6",
    });
});

Deno.test("a poll is sent without its blank options", () => {
    const body = toStatusDraft(draft({
        poll: { options: ["Yes", " ", "No", ""], expiresIn: 86400, multiple: true },
    }));

    assertEquals(body.poll, { options: ["Yes", "No"], expires_in: 86400, multiple: true });
});

/** An api that records what it was given. */
const fakeApi = () => {
    const calls: { method: string; body: StatusCreate; at?: string }[] = [];
    const scheduled = { id: "s1" } as ScheduledStatus;
    const api: SubmitApi = {
        post: (body) => {
            calls.push({ method: "post", body });

            return Promise.resolve(status({ id: "99" }));
        },
        schedule: (body, at) => {
            calls.push({ method: "schedule", body, at });

            return Promise.resolve(scheduled);
        },
    };

    return { api, calls, scheduled };
};

Deno.test("a draft without a time is posted", async () => {
    const { api, calls } = fakeApi();
    const result = await submit(api, draft());

    assertEquals(result.kind, "posted");
    assertEquals(result.kind === "posted" ? result.status.id : "", "99");
    assertEquals(calls.map(({ method }) => method), ["post"]);
});

Deno.test("posting and scheduling pass the idempotency key on", async () => {
    const keys: (string | undefined)[] = [];
    const api: SubmitApi = {
        post: (_body, options) => {
            keys.push(options?.idempotencyKey);

            return Promise.resolve(status());
        },
        schedule: (_body, _at, options) => {
            keys.push(options?.idempotencyKey);

            return Promise.resolve({ id: "s1" } as ScheduledStatus);
        },
    };

    await submit(api, draft(), { idempotencyKey: "a" });
    await submit(api, draft({ scheduledAt: "2027-01-01T00:00:00.000Z" }), { idempotencyKey: "b" });

    assertEquals(keys, ["a", "b"]);
});

Deno.test("a draft with a time is scheduled", async () => {
    const { api, calls, scheduled } = fakeApi();
    const result = await submit(api, draft({ scheduledAt: "2027-01-01T00:00:00.000Z" }));

    assertEquals(result, { kind: "scheduled", scheduled });
    assertEquals(calls.map(({ method, at }) => [method, at]), [[
        "schedule",
        "2027-01-01T00:00:00.000Z",
    ]]);
});

const limits = { ...composeLimits(undefined), characters: 10 };
const poll = (options: string[]) => ({ options, expiresIn: 300, multiple: false });

Deno.test("a draft needs text, media or a poll", () => {
    assertEquals(canSubmit(draft({ text: "  " }), limits), false);
    assertEquals(canSubmit(draft(), limits), true);
    assertEquals(canSubmit(draft({ text: "", media: [media("a")] }), limits), true);
    assertEquals(canSubmit(draft({ text: "", poll: poll(["A", "B"]) }), limits), true);
});

Deno.test("a poll needs two options that aren't blank", () => {
    assertEquals(canSubmit(draft({ text: "", poll: poll(["A", " "]) }), limits), false);
    assertEquals(canSubmit(draft({ poll: poll(["A"]) }), limits), false);
});

Deno.test("a draft may be as long as the limit and no longer", () => {
    assertEquals(canSubmit(draft({ text: "x".repeat(10) }), limits), true);
    assertEquals(canSubmit(draft({ text: "x".repeat(11) }), limits), false);
    assertEquals(canSubmit(draft({ text: "x".repeat(6), spoiler: "y".repeat(5) }), limits), false);
});

Deno.test("a draft can't have both a poll and media", () => {
    assertEquals(canSubmit(draft({ media: [media("a")], poll: poll(["A", "B"]) }), limits), false);
});

Deno.test("a quote needs no text", () => {
    assertEquals(canSubmit(draft({ text: "", quotedStatusId: "7" }), limits), true);
});

Deno.test("a draft can't have more media than the limit", () => {
    const four = ["a", "b", "c", "d"].map(media);

    assertEquals(canSubmit(draft({ media: four }), limits), true);
    assertEquals(canSubmit(draft({ media: [...four, media("e")] }), limits), false);
});

Deno.test("a poll can't have more options or longer ones than the limits", () => {
    assertEquals(canSubmit(draft({ poll: poll(["A", "B", "C", "D"]) }), limits), true);
    assertEquals(canSubmit(draft({ poll: poll(["A", "B", "C", "D", "E"]) }), limits), false);
    assertEquals(canSubmit(draft({ poll: poll(["A", "x".repeat(51)]) }), limits), false);
});

Deno.test("a poll option may be as long as the limit", () => {
    assertEquals(canSubmit(draft({ poll: poll(["A", "x".repeat(50)]) }), limits), true);
});
