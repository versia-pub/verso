import { assertEquals, assertNotEquals } from "@std/assert";
import { FakeTime } from "@std/testing/time";
import { mediaAttachment } from "../../api/testing.ts";
import { memoryStore, type Reply } from "../../session/testing.ts";
import { draftMedia, emptyPoll } from "./attachments.ts";
import { AUTOSAVE_DELAY } from "./autosave.ts";
import { emptyDraft, listDrafts } from "./drafts.ts";
import { composeLimits } from "./limits.ts";
import { alice, bob, composer, gate, minutesAhead, png, saveFor } from "./testing.ts";
import { settle } from "../../live/testing.ts";
import { importRunes } from "../../testing/runes.ts";

const { observe } = await importRunes<typeof import("../../testing/root.svelte.ts")>(
    import.meta.resolve("../../testing/root.svelte.ts"),
);

const media = (id: string) => draftMedia(mediaAttachment({ id, description: "A cat" }), "1");

const texts = (store: ReturnType<typeof memoryStore>, accountId: string): string[] =>
    listDrafts(store, accountId).map(({ text }) => text).sort();

Deno.test("a composer takes the account its target names when it is signed in", async () => {
    using c = await composer({ accounts: [alice, bob], target: { accountId: "2" } });

    assertEquals(c.state.accountId, "2");
});

Deno.test("a composer takes the current account when its target names one that isn't signed in", async () => {
    using c = await composer({ accounts: [alice, bob], target: { accountId: "9" } });

    assertEquals(c.state.accountId, "1");
});

Deno.test("a composer without a target takes the current account", async () => {
    using c = await composer({ accounts: [alice, bob], current: "2" });

    assertEquals(c.state.accountId, "2");
});

Deno.test("a composer opens the draft saved for its account and target", async () => {
    const store = memoryStore();
    saveFor(store, "1", { text: "Saved" });
    saveFor(store, "2", { text: "Bob's" });

    using c = await composer({ accounts: [alice, bob], store });

    assertEquals(c.state.draft.text, "Saved");
    assertEquals(c.messages(), []);
});

Deno.test("a draft that can't be read is said so, and a new one opens", async () => {
    const store = memoryStore();
    const blocked = {
        ...store,
        getItem: (): never => {
            throw new Error("blocked");
        },
    };

    using c = await composer({ store: blocked });

    assertEquals(c.state.draft.text, "");
    assertEquals(c.messages().includes("Couldn't open your saved draft."), true);
});

Deno.test("a change updates the draft", async () => {
    using c = await composer();

    c.state.change({ text: "Hi", sensitive: true });

    assertEquals([c.state.draft.text, c.state.draft.sensitive], ["Hi", true]);
});

Deno.test("a change is saved a moment later, and flush saves it at once", async () => {
    using c = await composer();
    using time = new FakeTime();

    c.state.change({ text: "Hi" });
    time.tick(AUTOSAVE_DELAY - 1);
    assertEquals(texts(c.store, "1"), []);

    time.tick(1);
    assertEquals(texts(c.store, "1"), ["Hi"]);

    c.state.change({ text: "Hi there" });
    c.state.flush();
    assertEquals(texts(c.store, "1"), ["Hi there"]);
});

Deno.test("media can be added until a poll starts or the files reach the limit", async () => {
    const { mediaAttachments } = composeLimits(undefined);
    using c = await composer();
    assertEquals(c.state.canAddMedia, true);

    c.state.change({
        media: Array.from({ length: mediaAttachments - 1 }, (_, i) => media(`m${i}`)),
    });
    assertEquals(c.state.canAddMedia, true);

    c.state.change({ media: [...c.state.draft.media, media("last")] });
    assertEquals(c.state.canAddMedia, false);

    c.state.change({ media: [], poll: emptyPoll(c.state.limits) });
    assertEquals(c.state.canAddMedia, false);
});

Deno.test("an upload under way counts toward the limit on media", async () => {
    const { mediaAttachments } = composeLimits(undefined);
    const held = gate<Reply>();
    using c = await composer({ routes: { "POST /api/v2/media": () => held.promise } });
    c.state.change({
        media: Array.from({ length: mediaAttachments - 1 }, (_, i) => media(`m${i}`)),
    });

    const adding = c.state.addFiles([png()]);

    assertEquals(c.state.canAddMedia, false);

    c.state.destroy();
    await adding;
});

Deno.test("a poll can start when there is no poll, media or upload", async () => {
    using c = await composer();

    assertEquals(c.state.canStartPoll, true);

    c.state.startPoll();
    assertEquals(c.state.canStartPoll, false);
});

Deno.test("a poll can't start while the draft has media", async () => {
    using c = await composer();

    c.state.change({ media: [media("m1")] });
    c.state.startPoll();

    assertEquals(c.state.canStartPoll, false);
    assertEquals(c.state.draft.poll, null);
});

Deno.test("a poll can't start while an upload is pending", async () => {
    const held = gate<Reply>();
    using c = await composer({ routes: { "POST /api/v2/media": () => held.promise } });

    const adding = c.state.addFiles([png()]);
    c.state.startPoll();

    assertEquals(c.state.canStartPoll, false);
    assertEquals(c.state.draft.poll, null);

    c.state.destroy();
    await adding;
});

Deno.test("posting is off until there is something to post", async () => {
    using c = await composer();
    assertEquals(c.state.disabled, true);

    c.state.change({ text: "Hi" });
    assertEquals(c.state.disabled, false);
});

Deno.test("once handed off, the composer keeps its text, and posting or saving does nothing", async () => {
    const held = gate<Reply>();
    using c = await composer({
        routes: {
            "POST /api/v1/statuses": () => held.promise,
            "POST /api/v2/media": { body: mediaAttachment() },
        },
    });
    const time = new FakeTime();
    c.state.change({ text: "Hi" });

    c.state.post();
    c.state.post();
    c.state.change({ text: "Later" });
    await c.state.addFiles([png()]);
    c.state.startPoll();
    time.tick(AUTOSAVE_DELAY);
    c.state.flush();
    c.state.destroy();
    // Settling below needs real timers.
    time.restore();

    assertEquals([c.sent(), c.state.draft.text, c.state.draft.poll], [1, "Hi", null]);
    assertEquals(c.seen.map(({ path }) => path), ["/api/v1/statuses"]);
    assertEquals(listDrafts(c.store, "1").map(({ text, id }) => [text, id === "new"]), [[
        "Hi",
        false,
    ]]);
    held.open({ status: 500 });
    await c.settled();
});

Deno.test("reloading a composer that handed off leaves its text", async () => {
    const held = gate<Reply>();
    using c = await composer({ routes: { "POST /api/v1/statuses": () => held.promise } });
    c.state.change({ text: "Hi" });
    c.state.post();

    c.state.reload();

    assertEquals([c.state.draft.text, c.texts], ["Hi", []]);
    held.open({ status: 500 });
    await c.settled();
});

Deno.test("posting is off while a clash waits for a decision", async () => {
    const store = memoryStore();
    saveFor(store, "2", { text: "Bob's" });
    using c = await composer({ accounts: [alice, bob], store });
    c.state.change({ text: "Hi" });

    c.state.switchAccount("2");

    assertEquals(c.state.disabled, true);
});

Deno.test("posting is off while a file is uploading", async () => {
    const held = gate<Reply>();
    using c = await composer({ routes: { "POST /api/v2/media": () => held.promise } });
    c.state.change({ text: "Hi" });

    const adding = c.state.addFiles([png()]);

    assertEquals(c.state.disabled, true);

    c.state.destroy();
    await adding;
});

Deno.test("posting is off for a time that is too soon", async () => {
    using c = await composer();

    c.state.change({ text: "Hi", scheduledAt: minutesAhead(1) });
    assertEquals(c.state.disabled, true);

    c.state.change({ scheduledAt: minutesAhead(10) });
    assertEquals(c.state.disabled, false);
});

Deno.test("switching account moves the draft to the account", async () => {
    using c = await composer({ accounts: [alice, bob] });
    c.state.change({ text: "Hi" });

    c.state.switchAccount("2");

    assertEquals(c.state.accountId, "2");
    assertEquals(c.state.draft.text, "Hi");
    assertEquals(texts(c.store, "2"), ["Hi"]);
    assertEquals(texts(c.store, "1"), []);
});

Deno.test("a change waiting to be saved isn't saved under the old account after a switch", async () => {
    using c = await composer({ accounts: [alice, bob] });
    using time = new FakeTime();
    c.state.change({ text: "Hi" });

    c.state.switchAccount("2");
    time.tick(AUTOSAVE_DELAY);

    assertEquals(texts(c.store, "1"), []);
});

Deno.test("a change after a switch is saved under the new account", async () => {
    using c = await composer({ accounts: [alice, bob] });
    c.state.change({ text: "Hi" });
    c.state.switchAccount("2");

    c.state.change({ text: "Hi there" });
    c.state.flush();

    assertEquals(texts(c.store, "2"), ["Hi there"]);
    assertEquals(texts(c.store, "1"), []);
});

Deno.test("an account with a draft for the same target makes the move wait", async () => {
    const store = memoryStore();
    saveFor(store, "2", { text: "Bob's" });
    using c = await composer({ accounts: [alice, bob], store });
    c.state.change({ text: "Hi" });

    c.state.switchAccount("2");

    assertEquals([c.state.accountId, c.state.clashWith], ["1", "2"]);
    assertEquals(texts(store, "1"), ["Hi"]);
    assertEquals(texts(store, "2"), ["Bob's"]);
});

Deno.test("choosing the current account again cancels a clash", async () => {
    const store = memoryStore();
    saveFor(store, "2", { text: "Bob's" });
    using c = await composer({ accounts: [alice, bob], store });
    c.state.change({ text: "Hi" });
    c.state.switchAccount("2");

    c.state.switchAccount("1");

    assertEquals([c.state.accountId, c.state.clashWith], ["1", undefined]);
});

Deno.test("resolving a clash replaces the other account's draft", async () => {
    const store = memoryStore();
    saveFor(store, "2", { text: "Bob's" });
    using c = await composer({ accounts: [alice, bob], store });
    c.state.change({ text: "Hi" });
    c.state.switchAccount("2");

    c.state.resolveClash(false);

    assertEquals([c.state.accountId, c.state.clashWith], ["2", undefined]);
    assertEquals(texts(store, "2"), ["Hi"]);
    assertEquals(texts(store, "1"), []);
});

Deno.test("resolving a clash with keepBoth keeps both drafts", async () => {
    const store = memoryStore();
    saveFor(store, "2", { text: "Bob's" });
    using c = await composer({ accounts: [alice, bob], store });
    c.state.change({ text: "Hi" });
    c.state.switchAccount("2");

    c.state.resolveClash(true);

    assertEquals(c.state.accountId, "2");
    assertEquals(texts(store, "2"), ["Bob's", "Hi"]);
    assertNotEquals(c.state.draft.id, "new");
});

Deno.test("resolving does nothing when no clash waits", async () => {
    using c = await composer({ accounts: [alice, bob] });
    c.state.change({ text: "Hi" });

    c.state.resolveClash(false);

    assertEquals(c.state.accountId, "1");
});

Deno.test("an account that isn't signed in can't be switched to", async () => {
    using c = await composer({ accounts: [alice, bob] });

    c.state.switchAccount("9");

    assertEquals([c.state.accountId, c.state.clashWith], ["1", undefined]);
});

Deno.test("the account can't be switched once the draft is handed off", async () => {
    const held = gate<Reply>();
    using c = await composer({
        accounts: [alice, bob],
        routes: { "POST /api/v1/statuses": () => held.promise },
    });
    c.state.change({ text: "Hi" });

    c.state.post();
    c.state.switchAccount("2");

    assertEquals(c.state.accountId, "1");
    assertEquals(texts(c.store, "2"), []);

    held.open({ status: 500 });
    await c.settled();
});

Deno.test("a draft the outbox holds is left out of the other drafts until it is let go", async () => {
    using c = await composer({
        routes: { "POST /api/v1/statuses": { status: 500, body: { error: "Nope" } } },
    });
    c.state.change({ text: "Hi" });
    await c.post();
    const [held] = c.outbox.of("1");
    const counts = observe(() => c.state.otherDrafts().length);
    await settle();

    c.outbox.dismiss(held?.id ?? "");
    await settle();

    assertEquals(counts.seen, [0, 1]);
    counts.stop();
});

Deno.test("a draft a target carries is saved, so closing the composer doesn't lose it", async () => {
    const draft = { ...emptyDraft("public"), id: "sent", text: "Kept in memory" };
    using c = await composer({ target: { draftId: "sent", draft } });

    c.state.destroy();

    assertEquals(c.state.draft.text, "Kept in memory");
    assertEquals(texts(c.store, "1"), ["Kept in memory"]);
});

Deno.test("other drafts are the account's other drafts that have something in them", async () => {
    const store = memoryStore();
    saveFor(store, "1", { id: "a", text: "A" });
    saveFor(store, "1", { id: "b", text: "B" });
    saveFor(store, "1", { id: "empty" });
    saveFor(store, "2", { id: "c", text: "Bob's" });
    using c = await composer({ accounts: [alice, bob], store });
    c.state.change({ text: "Open" });
    c.state.flush();

    assertEquals(c.state.otherDrafts().map(({ id }) => id).sort(), ["a", "b"]);
});

Deno.test("deleting a draft removes it from the other drafts", async () => {
    const store = memoryStore();
    saveFor(store, "1", { id: "a", text: "A" });
    saveFor(store, "1", { id: "b", text: "B" });
    using c = await composer({ store });
    assertEquals(c.state.otherDrafts().length, 2);

    c.state.deleteDraft("a");

    assertEquals(c.state.otherDrafts().map(({ id }) => id), ["b"]);
});

Deno.test("the draft that is open is never deleted", async () => {
    using c = await composer();
    c.state.change({ text: "Open" });
    c.state.flush();

    c.state.deleteDraft(c.state.draft.id);

    assertEquals(texts(c.store, "1"), ["Open"]);
});
