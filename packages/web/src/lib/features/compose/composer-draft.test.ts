import { assert, assertEquals, assertRejects, assertThrows } from "@std/assert";
import { ApiError, createClient, type Status, type StatusSource } from "../../api/mod.ts";
import { status } from "../../api/testing.ts";
import { memoryStore } from "../../session/testing.ts";
import { draftClash, draftTarget, editTarget, loadDraft, moveDraft } from "./composer-draft.ts";
import { draftIdFor, emptyDraft, listDrafts, saveDraft } from "./drafts.ts";
import { trackSave } from "./edit.ts";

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
    assertEquals([post.text, post.visibility, post.id], ["", "private", "new"]);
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

Deno.test("a new quote starts no wider than the post it quotes", () => {
    const preferences = ["public", "unlisted", "private", "direct"] as const;
    const expected = {
        public: ["public", "unlisted", "private", "direct"],
        unlisted: ["unlisted", "unlisted", "private", "direct"],
        private: ["private", "private", "private", "direct"],
    } as const;

    for (const quoted of ["public", "unlisted", "private"] as const) {
        const quoteOf = status({ id: "8", visibility: quoted });

        const started = preferences.map((preferred) =>
            loadDraft(memoryStore(), "7", { quoteOf }, preferred).draft.visibility
        );

        assertEquals(started, [...expected[quoted]], quoted);
    }
});

Deno.test("a reply that quotes starts with the most private of the three", () => {
    const visibilityOf = (
        answered: "public" | "private",
        quoted: "public" | "unlisted",
        preferred: "public" | "direct",
    ) => loadDraft(memoryStore(), "7", {
        replyTo: status({ id: "9", visibility: answered }),
        quoteOf: status({ id: "8", visibility: quoted }),
    }, preferred).draft.visibility;

    assertEquals(visibilityOf("private", "unlisted", "public"), "private");
    assertEquals(visibilityOf("public", "unlisted", "public"), "unlisted");
    assertEquals(visibilityOf("private", "public", "direct"), "direct");
});

Deno.test("a saved quote draft keeps its visibility", () => {
    const store = memoryStore();
    saveDraft(store, "1", { ...saved("quoting"), id: draftIdFor({ quoteOf: "8" }) });
    const quoteOf = status({ id: "8", visibility: "private" });

    const { draft } = loadDraft(store, "1", { quoteOf }, "public");

    assertEquals(draft.visibility, "unlisted");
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

Deno.test("the draft a target carries is used only when no saved one has its id", () => {
    const store = memoryStore();
    const carried = { ...saved("carried"), id: "sent" };
    saveDraft(store, "1", { ...saved("other"), id: "new" });

    const unsaved = loadDraft(store, "1", { draftId: "sent", draft: carried }, "public");
    saveDraft(store, "1", { ...carried, text: "kept" });
    const kept = loadDraft(store, "1", { draftId: "sent", draft: carried }, "public");

    assertEquals([unsaved.draft.text, kept.draft.text], ["carried", "kept"]);
});

Deno.test("moving a draft saves it under the new account and deletes it from the old one", () => {
    const store = memoryStore();
    const draft = saved("hello");
    saveDraft(store, "1", draft);
    const earlier = () => new Date("2026-12-31T00:00:00Z");
    saveDraft(store, "2", { ...saved("other"), id: "keep" }, earlier);

    moveDraft(store, "1", "2", draft, { now: () => new Date("2027-01-01T00:00:00Z") });

    assertEquals(listDrafts(store, "1"), []);
    assertEquals(listDrafts(store, "2").map(({ id, text }) => [id, text]), [
        ["new", "hello"],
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
    assertEquals([fresh.id, fresh.text], ["new", ""]);
});

/** A client whose statuses are `answers` by id, as a status or an HTTP error code. */
const clientFor = (answers: Record<string, ReturnType<typeof status> | StatusSource | number>) => {
    const paths: string[] = [];
    const fetch = (input: URL | string | Request): Promise<Response> => {
        const { pathname } = new URL(input instanceof Request ? input.url : input);
        paths.push(pathname);
        const answer = answers[pathname.replace("/api/v1/statuses/", "")];
        if (answer === undefined) throw new Error(`Unexpected request: ${pathname}`);

        return Promise.resolve(
            typeof answer === "number"
                ? Response.json({ error: "no" }, { status: answer })
                : Response.json(answer),
        );
    };

    return { client: createClient("https://social.example", { fetch }), paths };
};

const answering = (inReplyToId: string | null, quotedStatusId: string | null) => ({
    ...saved("x"),
    inReplyToId,
    quotedStatusId,
});

Deno.test("a plain draft opens with its id and account, without a client or a request", async () => {
    const { client, paths } = clientFor({});

    const bare = await draftTarget(undefined, answering(null, null), "1");
    const withClient = await draftTarget(client, answering(null, null), "1");

    assertEquals(bare, { draftId: "new", accountId: "1" });
    assertEquals(withClient, bare);
    assertEquals(paths, []);
});

Deno.test("a draft opens with the statuses it answers and quotes", async () => {
    const reply = status({ id: "9" });
    const quote = status({ id: "8" });
    const { client } = clientFor({ "9": reply, "8": quote });

    const replyOnly = await draftTarget(client, answering("9", null), "1");
    const quoteOnly = await draftTarget(client, answering(null, "8"), "1");
    const both = await draftTarget(client, answering("9", "8"), "1");

    assertEquals(replyOnly, { draftId: "new", accountId: "1", replyTo: reply });
    assertEquals(quoteOnly, { draftId: "new", accountId: "1", quoteOf: quote });
    assertEquals(both, { draftId: "new", accountId: "1", replyTo: reply, quoteOf: quote });
});

Deno.test("a status that is gone is left out of the target", async () => {
    const quote = status({ id: "8" });
    const { client } = clientFor({ "9": 404, "8": quote });

    const target = await draftTarget(client, answering("9", "8"), "1");

    assertEquals(target, { draftId: "new", accountId: "1", quoteOf: quote });
    assertEquals("replyTo" in target, false);
});

Deno.test("a failure other than a missing status rejects", async () => {
    const { client } = clientFor({ "9": 500 });

    const error = await assertRejects(
        () => draftTarget(client, answering("9", null), "1"),
        ApiError,
    );

    assertEquals(error.status, 500);
});

Deno.test("a draft that answers a status can't open without a client", async () => {
    await assertRejects(() => draftTarget(undefined, answering("9", null), "1"));
});

const edit = () => {
    const published = status({ id: "10" });
    const original = {
        ...emptyDraft("public"),
        id: "edit-10",
        text: "Published",
        editing: { id: "10", base: null },
    };

    return { status: published, original };
};

Deno.test("an edit starts from the post, or from a kept edit that differs from it", () => {
    const store = memoryStore();
    const target = { edit: edit() };

    const fresh = loadDraft(store, "1", target, "public").draft;
    // Kept, but it says what the post does.
    saveDraft(store, "1", target.edit.original);
    const same = loadDraft(store, "1", target, "public").draft;
    saveDraft(store, "1", { ...target.edit.original, text: "Kept" });
    const kept = loadDraft(store, "1", target, "public").draft;

    assertEquals(fresh, target.edit.original);
    assertEquals(same, target.edit.original);
    assertEquals(kept.text, "Kept");
});

Deno.test("a draft that edits a post opens on that edit", async () => {
    const published = status({ id: "10", in_reply_to_id: "9" });
    const replyTo = status({ id: "9" });
    const { client } = clientFor({
        "10": published,
        "9": replyTo,
        "10/source": {
            id: "10",
            text: "Published",
            spoiler_text: "",
            content_type: "text/markdown",
        },
    });
    const draft = { ...saved("Kept"), id: "edit-10", editing: { id: "10", base: null } };

    const target = await draftTarget(client, draft, "1");

    assertEquals(target.accountId, "1");
    assertEquals(target.replyTo, replyTo);
    assertEquals(target.edit?.status, published);
    assertEquals(target.edit?.original.text, "Published");
    assertEquals(target.edit?.original.inReplyToId, "9");
});

const editOf = (quote: Status["quote"]) => {
    const source = { id: "10", text: "x", spoiler_text: "", content_type: "text/markdown" };
    const { client } = clientFor({ "10": status({ id: "10", quote }), "10/source": source });

    return editTarget(client, "10", "1");
};

Deno.test("an edit of a quote opens with the status it quotes", async () => {
    const quoted = status({ id: "8" });

    const target = await editOf({ state: "accepted", quoted_status: quoted });

    assertEquals(target?.quoteOf, quoted);
});

Deno.test("an edit has no quoted status when there is none to show", async () => {
    const quotes: Status["quote"][] = [
        null,
        { state: "deleted", quoted_status: null },
        { state: "accepted", quoted_status_id: "8" },
        { state: "blocked_account", quoted_status: status({ id: "8" }) },
        { state: "blocked_domain", quoted_status: status({ id: "8" }) },
        { state: "muted_account", quoted_status: status({ id: "8" }) },
    ];

    for (const quote of quotes) {
        const target = await editOf(quote);

        assert(target !== undefined && !("quoteOf" in target), JSON.stringify(quote));
    }
});

Deno.test("an edit of a post that is being saved waits for the server, even if it refuses", async () => {
    const { client, paths } = clientFor({ "10": 404 });
    const { promise, reject } = Promise.withResolvers<void>();
    const save = trackSave("10", promise);

    const target = editTarget(client, "10", "1");
    await Promise.resolve();
    const before = paths.length;
    reject(new Error("refused"));

    await assertRejects(() => save);
    assertEquals(await target, undefined);
    assertEquals([before, paths.length], [0, 1]);
});

Deno.test("an edit of a post that is gone opens as a new post", async () => {
    const store = memoryStore();
    const { client } = clientFor({ "10": 404 });
    const draft = saveDraft(store, "1", {
        ...saved("Kept"),
        id: "edit-10",
        editing: { id: "10", base: null },
    });

    const gone = await editTarget(client, "10", "1");
    const target = await draftTarget(client, draft, "1");
    const opened = loadDraft(store, "1", target, "public").draft;

    assertEquals(gone, undefined);
    assertEquals(target, { draftId: "edit-10", accountId: "1" });
    assertEquals([opened.text, opened.editing], ["Kept", null]);
});
