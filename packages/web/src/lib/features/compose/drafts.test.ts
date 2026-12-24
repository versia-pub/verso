import { assertEquals, assertNotEquals } from "@std/assert";
import { memoryStore } from "../../session/testing.ts";
import {
    deleteDraft,
    type Draft,
    draftIdFor,
    emptyDraft,
    listDrafts,
    saveDraft,
} from "./drafts.ts";

const at = (time: string) => () => new Date(time);

const draft = (text: string): Draft => ({ ...emptyDraft("public"), text });

Deno.test("an empty draft has a new id and the given visibility", () => {
    const first = emptyDraft("unlisted");

    assertEquals(first.visibility, "unlisted");
    assertEquals(first.text, "");
    assertNotEquals(first.id, emptyDraft("unlisted").id);
});

Deno.test("a status has one draft for its edit, whatever else it answers or quotes", () => {
    assertEquals(draftIdFor({ edit: "3" }), "edit-3");
    assertEquals(draftIdFor({ edit: "3", replyTo: "1", quoteOf: "2" }), "edit-3");
});

Deno.test("a draft stored without the edited status still loads", () => {
    const { editing: _, ...old } = { ...draft("Old"), updatedAt: "2026-02-01T00:00:00.000Z" };
    const store = memoryStore({ "verso.drafts.1": JSON.stringify([old]) });

    assertEquals(listDrafts(store, "1"), [{ ...old, editing: null }]);
});

Deno.test("the status a draft edits is kept", () => {
    const store = memoryStore();
    const editing = { id: "3", base: "2026-02-01T00:00:00.000Z" };
    const saved = saveDraft(store, "1", { ...draft("Edited"), editing });

    assertEquals(listDrafts(store, "1"), [saved]);
    assertEquals(saved.editing, editing);
});

Deno.test("an account with no drafts has none", () => {
    assertEquals(listDrafts(memoryStore(), "1"), []);
});

Deno.test("a saved draft is listed with the time it was saved", () => {
    const store = memoryStore();
    const saved = saveDraft(store, "1", draft("Hi"), at("2026-02-01T00:00:00.000Z"));

    assertEquals(saved.updatedAt, "2026-02-01T00:00:00.000Z");
    assertEquals(listDrafts(store, "1"), [saved]);
    assertEquals(listDrafts(store, "2"), []);
});

Deno.test("saving a draft again replaces it, and the latest saved comes first", () => {
    const store = memoryStore();
    const first = saveDraft(store, "1", draft("One"), at("2026-02-01T00:00:00.000Z"));
    saveDraft(store, "1", draft("Two"), at("2026-02-02T00:00:00.000Z"));
    saveDraft(store, "1", { ...first, text: "One again" }, at("2026-02-03T00:00:00.000Z"));

    assertEquals(listDrafts(store, "1").map(({ text }) => text), ["One again", "Two"]);
});

Deno.test("a deleted draft is gone", () => {
    const store = memoryStore();
    const one = saveDraft(store, "1", draft("One"), at("2026-02-01T00:00:00.000Z"));
    const two = saveDraft(store, "1", draft("Two"), at("2026-02-02T00:00:00.000Z"));

    deleteDraft(store, "1", one.id);

    assertEquals(listDrafts(store, "1"), [two]);
});

Deno.test("stored data that isn't JSON or a list is dropped", () => {
    assertEquals(listDrafts(memoryStore({ "verso.drafts.1": "{" }), "1"), []);
    assertEquals(listDrafts(memoryStore({ "verso.drafts.1": "{}" }), "1"), []);
});

Deno.test("an entry that isn't a draft is dropped and the rest are kept", () => {
    const good = { ...draft("Good"), updatedAt: "2026-02-01T00:00:00.000Z" };
    const store = memoryStore({
        "verso.drafts.1": JSON.stringify([{ id: "x" }, good, { ...good, visibility: "nobody" }]),
    });

    assertEquals(listDrafts(store, "1"), [good]);

    saveDraft(store, "1", draft("New"), at("2026-02-02T00:00:00.000Z"));

    assertEquals(listDrafts(store, "1").length, 2);
});

Deno.test("only the 50 latest drafts are kept", () => {
    const store = memoryStore();
    for (let day = 1; day <= 51; day++) {
        const time = `2026-03-01T00:${String(day).padStart(2, "0")}:00.000Z`;
        saveDraft(store, "1", draft(`Draft ${day}`), at(time));
    }
    const drafts = listDrafts(store, "1");

    assertEquals(drafts.length, 50);
    assertEquals(drafts[0]?.text, "Draft 51");
    assertEquals(drafts.at(-1)?.text, "Draft 2");
});

Deno.test("a draft saved by a clock behind the stored ones is kept at the cap", () => {
    const store = memoryStore();
    for (let minute = 1; minute <= 50; minute++) {
        const time = `2026-03-01T00:${String(minute).padStart(2, "0")}:00.000Z`;
        saveDraft(store, "1", draft(`Draft ${minute}`), at(time));
    }

    const late = saveDraft(store, "1", draft("Late"), at("2020-01-01T00:00:00.000Z"));
    const drafts = listDrafts(store, "1");

    assertEquals(drafts.length, 50);
    assertEquals(drafts.some(({ id }) => id === late.id), true);
    assertEquals(drafts.some(({ text }) => text === "Draft 1"), false);
});

Deno.test("stored drafts with the same id are listed once", () => {
    const one = { ...draft("Old"), updatedAt: "2026-02-01T00:00:00.000Z" };
    const store = memoryStore({
        "verso.drafts.1": JSON.stringify([one, {
            ...one,
            text: "New",
            updatedAt: "2026-02-02T00:00:00.000Z",
        }]),
    });

    assertEquals(listDrafts(store, "1").map(({ text }) => text), ["New"]);
});

Deno.test("saving the same draft twice stores one entry", () => {
    const store = memoryStore();
    const first = saveDraft(store, "1", draft("One"), at("2026-02-01T00:00:00.000Z"));
    saveDraft(store, "1", { ...first, text: "Two" }, at("2026-02-02T00:00:00.000Z"));

    const raw: unknown = JSON.parse(store.getItem("verso.drafts.1") ?? "null");

    assertEquals(Array.isArray(raw) ? raw.length : -1, 1);
});

Deno.test("an empty draft has no content and takes the visibility it is given", () => {
    const empty = emptyDraft("public");

    assertEquals(empty.visibility, "public");
    assertEquals(empty.markdownMode, false);
    assertEquals(empty.sensitive, false);
    assertEquals(empty.spoiler, "");
    assertEquals(empty.language, null);
    assertEquals(empty.inReplyToId, null);
    assertEquals(empty.quotedStatusId, null);
    assertEquals(empty.poll, null);
    assertEquals(empty.media, []);
    assertEquals(empty.scheduledAt, null);
});

Deno.test("a draft's id is fixed by what it answers or quotes", () => {
    assertEquals(draftIdFor(), "new");
    assertEquals(draftIdFor({}), "new");
    assertEquals(draftIdFor({ replyTo: "42" }), "reply-42");
    assertEquals(draftIdFor({ quoteOf: "7" }), "quote-7");
    assertEquals(draftIdFor({ replyTo: "42", quoteOf: "7" }), "reply-42-quote-7");
});

Deno.test("drafts saved under a target's id come back for that target only", () => {
    const store = memoryStore();
    saveDraft(store, "1", { ...draft("A"), id: draftIdFor() });
    saveDraft(store, "1", { ...draft("B"), id: draftIdFor({ replyTo: "42" }) });
    saveDraft(store, "1", { ...draft("C"), id: draftIdFor() });

    const texts = (id: string) =>
        listDrafts(store, "1").filter((d) => d.id === id).map((d) => d.text);

    assertEquals(texts("new"), ["C"]);
    assertEquals(texts(draftIdFor({ replyTo: "42" })), ["B"]);
    assertEquals(texts(draftIdFor({ replyTo: "43" })), []);
});

Deno.test("a draft saved before focus points existed loads with no focus", () => {
    const media = {
        id: "1",
        description: "",
        previewUrl: null,
        type: "image",
        url: "",
        accountId: "1",
    };
    const old = { ...draft("Hi"), updatedAt: "2026-02-01T00:00:00.000Z", media: [media] };
    const store = memoryStore({ "verso.drafts.1": JSON.stringify([old]) });

    assertEquals(listDrafts(store, "1").map((saved) => saved.media), [[{ ...media, focus: null }]]);
});
