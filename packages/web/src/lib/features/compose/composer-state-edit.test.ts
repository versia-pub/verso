import { assertEquals } from "@std/assert";
import type { Status, StatusSource } from "../../api/mod.ts";
import { mediaAttachment, status } from "../../api/testing.ts";
import { memoryStore, type Reply } from "../../session/testing.ts";
import { type Draft, listDrafts, saveDraft } from "./drafts.ts";
import { editDraft } from "./post-draft.ts";
import type { ComposerTarget } from "./target.ts";
import {
    alice,
    bob,
    composer,
    gate,
    png,
    type SetupOptions,
    type TestComposer,
} from "./testing.ts";

const route = "PUT /api/v1/statuses/10";

const source = (fields: Partial<StatusSource> = {}): StatusSource => ({
    id: "10",
    text: "Hello",
    spoiler_text: "",
    content_type: "text/markdown",
    ...fields,
});

/** A target that edits a published status of alice's, which says `text`. */
const editing = (fields: Partial<Status> = {}, text = "Hello") => {
    const published = status(fields);
    const original = editDraft(published, source({ text }), alice.id);

    return {
        accountId: alice.id,
        edit: { status: published, original },
    } satisfies ComposerTarget;
};

const poll: NonNullable<Status["poll"]> = {
    id: "p1",
    expires_at: null,
    expired: false,
    multiple: false,
    votes_count: 0,
    voters_count: 0,
    options: [{ title: "Yes", votes_count: 0 }, { title: "No", votes_count: 0 }],
    emojis: [],
    voted: false,
    own_votes: [],
};

const media = {
    media_attachments: [mediaAttachment({ id: "m1" }), mediaAttachment({ id: "m2" })],
};

const open = (options: SetupOptions = {}): Promise<TestComposer> =>
    composer({ target: editing(), routes: { [route]: { body: status() } }, ...options });

/** The drafts on the device after what is waiting is saved. */
const stored = (test: TestComposer, accountId = alice.id): Draft[] => {
    test.state.flush();

    return listDrafts(test.store, accountId);
};

const texts = (test: TestComposer): string[] => stored(test).map(({ text }) => text);

/** What the device holds of an edit that began when the post was last edited at `base`. */
const keptOnDevice = (base: string | null, text = "Kept") => {
    const store = memoryStore();
    const { original } = editing().edit;
    saveDraft(store, alice.id, { ...original, text, editing: { id: "10", base } });

    return store;
};

/** A route that answers once `answer` is called. */
const held = () => {
    const { promise, open } = gate<Reply>();

    return { route: () => promise, answer: open };
};

Deno.test("opening an edit and closing it stores and sends nothing", async () => {
    using test = await open();

    assertEquals(test.state.edit?.status.id, "10");
    assertEquals(test.state.draft.text, "Hello");
    assertEquals(test.state.disabled, true);
    await test.post();

    test.state.destroy();

    assertEquals(stored(test), []);
    assertEquals(test.seen, []);
});

Deno.test("opening an edit deletes a kept one that says what the post does by now", async () => {
    using test = await open({ store: keptOnDevice(null, "Hello") });

    assertEquals(test.state.keptEdit, undefined);
    assertEquals(stored(test), []);
});

Deno.test("an edit that is typed and then undone is stored and then deleted", async () => {
    using test = await open();

    test.state.change({ text: "Hello there" });
    assertEquals(texts(test), ["Hello there"]);
    assertEquals(test.state.disabled, false);

    test.state.change({ text: "Hello" });
    assertEquals(stored(test), []);
    assertEquals(test.state.disabled, true);
});

Deno.test("an edit whose text was emptied is stored, but can't be saved", async () => {
    using test = await open();

    test.state.change({ text: "" });

    assertEquals(texts(test), [""]);
    assertEquals(test.state.disabled, true);
});

Deno.test("a post with only media may keep its text blank", async () => {
    using test = await open({ target: editing(media, "") });
    assertEquals(test.state.disabled, true);

    test.state.describeMedia("m1", "A cat");

    assertEquals(test.state.disabled, false);
    assertEquals(stored(test)[0]?.media[0]?.description, "A cat");
});

Deno.test("changing only the order of the media is a change", async () => {
    using test = await open({ target: editing(media) });

    test.state.moveMedia("m2", 0);

    assertEquals(test.state.disabled, false);
    assertEquals(stored(test)[0]?.media.map(({ id }) => id), ["m2", "m1"]);

    test.state.moveMedia("m2", 1);
    assertEquals(stored(test), []);
});

Deno.test("a published post takes no new poll, and one with a poll takes no media", async () => {
    using plain = await open();
    plain.state.startPoll();
    assertEquals([plain.state.canStartPoll, plain.state.draft.poll], [false, null]);
    assertEquals(plain.state.canAddMedia, true);

    using test = await open({ target: editing({ poll }) });
    await test.state.addFiles([png()]);

    assertEquals([test.state.hasPoll, test.state.canAddMedia], [true, false]);
    assertEquals(test.messages(), ["A post with a poll can’t have media."]);
    assertEquals(test.state.pending, []);
    assertEquals(test.seen, []);
});

Deno.test("a poll is no content, so a post with one can't be saved with blank text", async () => {
    using test = await open({ target: editing({ poll }) });

    test.state.change({ text: " " });

    assertEquals(test.state.disabled, true);
});

Deno.test("an upload keeps an edit from being saved, and starting over stops it", async () => {
    const upload = held();
    using test = await open({ routes: { "POST /api/v2/media": upload.route } });
    test.state.change({ text: "New" });

    const added = test.state.addFiles([png()]);
    assertEquals([test.state.pending.length, test.state.disabled], [1, true]);

    test.state.startOver();
    await added;

    assertEquals(test.state.pending, []);
    assertEquals(test.state.draft.media, []);
});

Deno.test("a kept edit is restored with its own base, and says if the post changed since", async () => {
    const edited_at = "2026-03-01T00:00:00.000Z";
    using same = await open({
        target: editing({ edited_at }),
        store: keptOnDevice(edited_at),
    });
    using other = await open({
        target: editing({ edited_at }),
        store: keptOnDevice(null),
    });

    assertEquals([same.state.draft.text, same.state.keptEdit], ["Kept", "kept"]);
    assertEquals([other.state.draft.text, other.state.keptEdit], ["Kept", "outdated"]);
    assertEquals(other.state.disabled, false);

    other.state.change({ text: "Kept still" });

    assertEquals(stored(other)[0]?.editing, { id: "10", base: null });
});

Deno.test("an edit that began here has no kept notice", async () => {
    using test = await open();

    test.state.change({ text: "New" });
    test.state.flush();

    assertEquals(test.state.keptEdit, undefined);
});

Deno.test("a kept edit typed back to the post is gone, and the next starts from the post", async () => {
    const edited_at = "2026-03-01T00:00:00.000Z";
    using test = await open({ target: editing({ edited_at }), store: keptOnDevice(null) });

    test.state.change({ text: "Hello" });
    assertEquals([test.state.keptEdit, stored(test)], [undefined, []]);

    test.state.change({ text: "Again" });

    assertEquals(test.state.keptEdit, undefined);
    assertEquals(stored(test)[0]?.editing, { id: "10", base: edited_at });
});

Deno.test("starting over puts the post back and removes the kept edit", async () => {
    using test = await open({ store: keptOnDevice(null) });
    test.state.change({ text: "Kept and more" });

    test.state.startOver();

    assertEquals(test.state.draft.text, "Hello");
    assertEquals(test.state.keptEdit, undefined);
    assertEquals(test.texts, ["Hello"]);
    assertEquals(stored(test), []);
});

Deno.test("reloading takes the edit another composer kept", async () => {
    using test = await open();
    const { original } = editing().edit;
    saveDraft(test.store, alice.id, { ...original, text: "From elsewhere" });

    test.state.reload();

    assertEquals(test.state.draft.text, "From elsewhere");
    assertEquals(test.state.keptEdit, "kept");
    assertEquals(test.texts, ["From elsewhere"]);
});

Deno.test("saving sends the edit, deletes the draft and updates the store", async () => {
    using test = await open({
        routes: { [route]: { body: status({ content: "<p>New</p>" }) } },
    });
    test.state.change({ text: "New" });

    await test.post();
    test.state.change({ text: "Late" });
    test.state.destroy();

    assertEquals(test.seen.map(({ method, path }) => `${method} ${path}`), [route]);
    assertEquals(JSON.parse(test.seen[0]?.body ?? "").status, "New");
    assertEquals(stored(test), []);
    assertEquals(test.entities.status("10")?.content, "<p>New</p>");
    assertEquals(test.messages(), ["Post edited."]);
    assertEquals(test.sent(), 1);
});

Deno.test("while an edit saves, nothing changes the draft and it isn't sent twice", async () => {
    const request = held();
    using test = await open({ routes: { [route]: request.route } });
    test.state.change({ text: "New" });

    test.state.post();
    test.state.post();
    test.state.change({ text: "Late" });
    test.state.startOver();
    // Later than the save, however fast the test runs.
    const later = () => new Date("2100-01-01T00:00:00Z");
    saveDraft(test.store, alice.id, { ...test.state.draft, text: "Elsewhere" }, later);
    test.state.reload();
    await test.state.addFiles([png()]);

    assertEquals([test.state.saving, test.state.disabled], [true, true]);
    assertEquals(test.state.draft.text, "New");
    assertEquals(test.state.pending, []);

    request.answer({ body: status() });
    await test.settled();

    assertEquals(test.seen.length, 1);
    assertEquals(test.sent(), 1);
    // Changed on the device while the server had it, so it stays.
    assertEquals(texts(test), ["Elsewhere"]);
});

for (
    const [name, answer, reason] of [
        ["422", { status: 422, body: { error: "Too long" } }, "Too long."],
        ["404", { status: 404, body: { error: "Record not found" } }, "Record not found."],
        ["no answer", (): never => {
            throw new TypeError("offline");
        }, "Can’t reach the server."],
    ] as const
) {
    Deno.test(`a save that fails with ${name} keeps the draft and says why`, async () => {
        using test = await open({ routes: { [route]: answer } });
        test.state.change({ text: "New" });

        await test.post();

        assertEquals(test.messages(), [`Couldn’t save your changes. ${reason}`]);
        assertEquals([test.state.saving, test.state.disabled], [false, false]);
        assertEquals(test.state.draft.text, "New");
        assertEquals(texts(test), ["New"]);
        assertEquals(test.sent(), 0);

        test.state.change({ text: "Newer" });
        assertEquals(texts(test), ["Newer"]);
    });
}

Deno.test("an edit closed while it saves still cleans up once saved", async () => {
    const request = held();
    using test = await open({ routes: { [route]: request.route } });
    test.state.change({ text: "New" });

    test.state.post();
    test.state.destroy();
    request.answer({ body: status() });
    await test.settled();

    assertEquals(stored(test), []);
    assertEquals(test.messages(), ["Post edited."]);
});

Deno.test("an edit closed while it saves says where the changes are if that fails", async () => {
    const request = held();
    using test = await open({ routes: { [route]: request.route } });
    test.state.change({ text: "New" });

    test.state.post();
    test.state.destroy();
    request.answer({ status: 500, body: { error: "Nope" } });
    await test.settled();

    assertEquals(test.messages(), ["Couldn’t save your changes. Nope. They’re in Drafts."]);
    assertEquals(texts(test), ["New"]);
});

Deno.test("an edit is saved although the device can't keep its draft", async () => {
    const store = memoryStore();
    using test = await open({
        store: {
            ...store,
            setItem: (): never => {
                throw new Error("quota");
            },
        },
    });
    test.state.change({ text: "New" });

    await test.post();

    assertEquals(test.messages(), ["Couldn’t keep your draft on this device.", "Post edited."]);
    assertEquals(test.sent(), 1);
});

Deno.test("editing as another account saves with its token and leaves the store alone", async () => {
    const tokens: (string | null)[] = [];
    const original = globalThis.fetch;
    const location = Object.getOwnPropertyDescriptor(globalThis, "location");
    Object.defineProperty(globalThis, "location", {
        value: { origin: "https://social.example" },
        configurable: true,
    });
    globalThis.fetch = (input, init): Promise<Response> => {
        tokens.push(new Request(input, init).headers.get("authorization"));

        return Promise.resolve(Response.json(status()));
    };

    try {
        using test = await open({ accounts: [bob, alice], current: bob.id, routes: {} });
        test.state.change({ text: "New" });

        await test.post();

        assertEquals(tokens, ["Bearer token-a"]);
        assertEquals(test.entities.status("10"), undefined);
        assertEquals(test.messages(), ["Post edited."]);
    } finally {
        globalThis.fetch = original;
        if (location === undefined) Reflect.deleteProperty(globalThis, "location");
        else Object.defineProperty(globalThis, "location", location);
    }
});

Deno.test("saving asks for missing descriptions once, as posting does", async () => {
    using test = await open({ target: editing(media) });
    test.state.change({ text: "New" });

    await test.post();
    assertEquals([test.state.askAlt, test.seen.length], [true, 0]);

    await test.post();
    assertEquals([test.state.askAlt, test.seen.length], [false, 1]);
});

Deno.test("editing a reply keeps its text, with no mention added", async () => {
    const replyTo = status({ id: "9" });
    using test = await open({
        target: { ...editing({ in_reply_to_id: "9" }), replyTo },
    });

    assertEquals([test.state.draft.text, test.state.draft.inReplyToId], ["Hello", "9"]);
    assertEquals(test.state.disabled, true);
});
