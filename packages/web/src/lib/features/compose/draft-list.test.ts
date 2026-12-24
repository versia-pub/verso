import { assertEquals } from "@std/assert";
import { type Draft, emptyDraft } from "./drafts.ts";
import { draftExcerpt, draftKind, otherDrafts } from "./draft-list.ts";

const draft = (fields: Partial<Draft> = {}): Draft => ({ ...emptyDraft("public"), ...fields });

const media = (id: string) => ({
    id,
    description: "",
    previewUrl: null,
    type: "image",
    url: "",
    accountId: "1",
    focus: null,
});

Deno.test("other drafts leave out the current one and empty ones, keeping the order", () => {
    const drafts = [
        draft({ id: "a", text: "one" }),
        draft({ id: "b", text: "  " }),
        draft({ id: "c", text: "two" }),
        draft({ id: "d", text: "three" }),
    ];

    assertEquals(otherDrafts(drafts, "c").map(({ id }) => id), ["a", "d"]);
});

Deno.test("other drafts hold an edit that took all the text out", () => {
    const edit = draft({ id: "edit-1", quotedStatusId: "2", editing: { id: "1", base: null } });

    assertEquals(otherDrafts([edit], "c"), [edit]);
    assertEquals(draftExcerpt(edit), "No text");
});

Deno.test("an excerpt is plain words on one line", () => {
    assertEquals(
        draftExcerpt(draft({ text: "**Hello**\n\nthere [friend](https://a.example)" })),
        "Hello there friend",
    );
});

Deno.test("a long excerpt is cut with an ellipsis", () => {
    assertEquals(draftExcerpt(draft({ text: "abcdefghij" }), 4), "abcd…");
    assertEquals(draftExcerpt(draft({ text: "abcd" }), 4), "abcd");
    assertEquals(draftExcerpt(draft({ text: "ab cdefgh" }), 3), "ab…");
    assertEquals(draftExcerpt(draft({ text: "a😀😀" }), 2), "a😀…");
});

Deno.test("a long spoiler standing in for the text is cut too", () => {
    assertEquals(draftExcerpt(draft({ spoiler: "abcdefghij" }), 4), "abcd…");
});

Deno.test("an excerpt holds 120 characters unless asked otherwise", () => {
    assertEquals(draftExcerpt(draft({ text: "a".repeat(120) })), "a".repeat(120));
    assertEquals(draftExcerpt(draft({ text: "a".repeat(121) })), `${"a".repeat(120)}…`);
});

Deno.test("without text an excerpt is the spoiler, the attachments or the poll", () => {
    const poll = { options: ["a", "b"], expiresIn: 60, multiple: false };

    assertEquals(draftExcerpt(draft({ spoiler: " Food ", media: [media("1")] })), "Food");
    assertEquals(draftExcerpt(draft({ spoiler: "  ", media: [media("1")] })), "1 attachment");
    assertEquals(draftExcerpt(draft({ media: [media("1")] })), "1 attachment");
    assertEquals(
        draftExcerpt(draft({ media: [media("1"), media("2"), media("3")] })),
        "3 attachments",
    );
    assertEquals(draftExcerpt(draft({ poll })), "Poll");
});

Deno.test("a draft that answers and quotes is a reply", () => {
    assertEquals(draftKind(draft({ inReplyToId: "1", quotedStatusId: "2" })), "reply");
    assertEquals(draftKind(draft({ quotedStatusId: "2" })), "quote");
    assertEquals(draftKind(draft()), "post");
});

Deno.test("a draft of an edit is one, whatever the status answers or quotes", () => {
    const editing = { id: "3", base: null };

    assertEquals(draftKind(draft({ editing })), "edit");
    assertEquals(draftKind(draft({ editing, inReplyToId: "1", quotedStatusId: "2" })), "edit");
});

Deno.test("an excerpt puts line breaks and runs of spaces on one line", () => {
    assertEquals(draftExcerpt(draft({ text: "one\ntwo   three" })), "one two three");
});
