import { assertEquals, assertThrows } from "@std/assert";
import { status } from "../../api/testing.ts";
import { memoryStore } from "../../session/testing.ts";
import { afterPost, draftClash, loadDraft, moveDraft } from "./composer-draft.ts";
import { draftIdFor, emptyDraft, listDrafts, saveDraft } from "./drafts.ts";

const saved = (text: string) => ({ ...emptyDraft("unlisted"), id: draftIdFor(), text });

Deno.test("a saved draft for the same target wins over the prefill", () => {
    const store = memoryStore();
    const target = { replyTo: status({ id: "9" }) };
    saveDraft(store, "1", { ...saved("half done"), id: draftIdFor({ replyTo: "9" }) });

    const { draft, failed } = loadDraft(store, "1", target, "public");

    assertEquals(draft.text, "half done");
    assertEquals(draft.visibility, "unlisted");
    assertEquals(failed, false);
});

Deno.test("without a saved draft a reply starts with mentions, and a new post with nothing", () => {
    const store = memoryStore();
    const replyTo = status({ id: "9" });

    const reply = loadDraft(store, "7", { replyTo }, "public").draft;
    const post = loadDraft(store, "1", {}, "private").draft;

    assertEquals(reply.text, `@${replyTo.account.acct} `);
    assertEquals(reply.inReplyToId, "9");
    assertEquals(reply.id, "reply-9");
    assertEquals([post.text, post.visibility, post.id], ["", "private", "inline"]);
});

Deno.test("a reply starts no wider than the post it answers", () => {
    const replyTo = status({ id: "9", visibility: "private" });

    const { draft } = loadDraft(memoryStore(), "7", { replyTo }, "public");

    assertEquals(draft.visibility, "private");
});

Deno.test("a quote loads the draft saved for that quote, or starts one quoting it", () => {
    const store = memoryStore();
    saveDraft(store, "1", { ...saved("quoting"), id: draftIdFor({ quoteOf: "8" }) });

    const same = loadDraft(store, "1", { quoteOf: status({ id: "8" }) }, "public").draft;
    const other = loadDraft(store, "1", { quoteOf: status({ id: "6" }) }, "public").draft;

    assertEquals(same.text, "quoting");
    assertEquals([other.text, other.id, other.quotedStatusId], ["", "quote-6", "6"]);
});

Deno.test("the text of a target follows the mentions", () => {
    const replyTo = status({ id: "9" });

    const { draft } = loadDraft(memoryStore(), "7", { replyTo, text: "thanks" }, "public");

    assertEquals(draft.text, `@${replyTo.account.acct} thanks`);
});

Deno.test("drafts of another account are not loaded, and a failing store is reported", () => {
    const store = memoryStore();
    saveDraft(store, "2", saved("theirs"));

    assertEquals(loadDraft(store, "1", {}, "public").draft.text, "");

    const broken = {
        ...store,
        getItem: (): never => {
            throw new Error("blocked");
        },
    };
    const loaded = loadDraft(broken, "1", {}, "public");

    assertEquals([loaded.draft.text, loaded.failed], ["", true]);
});

Deno.test("a posted draft keeps its id, target and visibility and loses the rest", () => {
    const draft = { ...saved("hello"), inReplyToId: "9", quotedStatusId: "8", spoiler: "cw" };

    const next = afterPost(draft);

    assertEquals(
        [next.id, next.inReplyToId, next.quotedStatusId, next.visibility],
        [draft.id, "9", "8", "unlisted"],
    );
    assertEquals([next.text, next.spoiler], ["", ""]);
    assertEquals(next.updatedAt, "");
});

Deno.test("moving a draft saves it under the new account and deletes it from the old one", () => {
    const store = memoryStore();
    const draft = saved("hello");
    saveDraft(store, "1", draft);
    saveDraft(store, "2", { ...saved("other"), id: "keep" });

    moveDraft(store, "1", "2", draft, { now: () => new Date("2027-01-01T00:00:00Z") });

    assertEquals(listDrafts(store, "1"), []);
    assertEquals(listDrafts(store, "2").map(({ id, text }) => [id, text]), [
        ["inline", "hello"],
        ["keep", "other"],
    ]);
    assertEquals(listDrafts(store, "2")[0]?.updatedAt, "2027-01-01T00:00:00.000Z");
});

Deno.test("moving an empty draft only deletes it from the old account", () => {
    const store = memoryStore();
    const draft = saved("");
    saveDraft(store, "1", { ...draft, text: "was here" });

    moveDraft(store, "1", "2", draft);

    assertEquals(listDrafts(store, "1"), []);
    assertEquals(listDrafts(store, "2"), []);
});

Deno.test("a draft that can't be saved under the new account stays with the old one", () => {
    const store = memoryStore();
    const draft = saved("hello");
    saveDraft(store, "1", draft);
    const full = {
        ...store,
        setItem: (): never => {
            throw new Error("quota");
        },
    };

    assertThrows(() => moveDraft(full, "1", "2", draft), Error, "quota");

    assertEquals(listDrafts(store, "1").map(({ text }) => text), ["hello"]);
    assertEquals(listDrafts(store, "2"), []);
});

Deno.test("moving a draft replaces the new account's draft with the same id", () => {
    const store = memoryStore();
    const draft = saved("mine");
    saveDraft(store, "1", draft);
    saveDraft(store, "2", saved("theirs"));

    const moved = moveDraft(store, "1", "2", draft);

    assertEquals(moved, draft);
    assertEquals(listDrafts(store, "1"), []);
    assertEquals(listDrafts(store, "2").map(({ text }) => text), ["mine"]);
});

Deno.test("keeping both saves the moved draft under a new id beside the new account's own", () => {
    const store = memoryStore();
    const draft = {
        ...saved("mine"),
        inReplyToId: "9",
        quotedStatusId: "8",
        visibility: "private" as const,
    };
    saveDraft(store, "1", draft);
    saveDraft(store, "2", saved("theirs"));

    const moved = moveDraft(store, "1", "2", draft, { keepBoth: true });

    assertEquals(moved !== undefined && moved.id !== draft.id, true);
    assertEquals(moved, { ...draft, id: moved?.id ?? "" });
    assertEquals(listDrafts(store, "1"), []);
    assertEquals(
        listDrafts(store, "2").map(({ id, text }) => [id === draft.id, text]).sort(),
        [[false, "mine"], [true, "theirs"]],
    );
});

Deno.test("keeping both still leaves the draft with the old account if saving fails", () => {
    const store = memoryStore();
    const draft = saved("mine");
    saveDraft(store, "1", draft);
    const full = {
        ...store,
        setItem: (): never => {
            throw new Error("quota");
        },
    };

    assertThrows(() => moveDraft(full, "1", "2", draft, { keepBoth: true }), Error, "quota");

    assertEquals(listDrafts(store, "1").map(({ text }) => text), ["mine"]);
});

Deno.test("a clash is a draft with content on both sides under the same id", () => {
    const store = memoryStore();
    const draft = saved("mine");
    saveDraft(store, "2", saved("theirs"));
    saveDraft(store, "3", { ...saved("other target"), id: "elsewhere" });
    saveDraft(store, "4", saved("   "));

    assertEquals(draftClash(store, "2", draft), true);
    assertEquals(draftClash(store, "3", draft), false);
    assertEquals(draftClash(store, "4", draft), false);
    assertEquals(draftClash(store, "5", draft), false);
    assertEquals(draftClash(store, "2", saved("")), false);
});

Deno.test("a draft opened by id wins over the one kept for the target", () => {
    const store = memoryStore();
    const target = { replyTo: status({ id: "9" }) };
    saveDraft(store, "1", { ...saved("for the reply"), id: "reply-9" });
    saveDraft(store, "1", { ...saved("picked"), id: "other" });

    const { draft } = loadDraft(store, "1", { ...target, draftId: "other" }, "public");

    assertEquals(draft.text, "picked");
});

Deno.test("an unknown draft id falls back to the draft for the target", () => {
    const store = memoryStore();
    const replyTo = status({ id: "9" });
    saveDraft(store, "1", { ...saved("for the reply"), id: "reply-9" });

    const kept = loadDraft(store, "1", { replyTo, draftId: "gone" }, "public").draft;
    const fresh = loadDraft(store, "1", { draftId: "gone" }, "public").draft;

    assertEquals(kept.text, "for the reply");
    assertEquals([fresh.id, fresh.text], ["inline", ""]);
});
