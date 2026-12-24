import { assert, assertEquals } from "@std/assert";
import { StatusUpdate } from "@versia/client-api";
import { type Draft, emptyDraft } from "./drafts.ts";
import { canSave, sameContent, toStatusUpdate } from "./edit.ts";
import { composeLimits } from "./limits.ts";

const limits = composeLimits(undefined);

const draft = (fields: Partial<Draft> = {}): Draft => ({ ...emptyDraft("public"), ...fields });

const media = (id: string, fields: Partial<Draft["media"][number]> = {}) => ({
    id,
    description: "",
    previewUrl: null,
    type: "image",
    url: "",
    accountId: "1",
    focus: null,
    ...fields,
});

const base = draft({
    text: "one\n\ntwo",
    media: [media("a", { description: "A", focus: { x: 0, y: 0.5 } }), media("b")],
});
const [first, second] = [base.media[0] ?? media("a"), base.media[1] ?? media("b")];

Deno.test("what saving doesn't send or change is no change", () => {
    const same = {
        ...base,
        id: "other",
        updatedAt: "2026-02-01T00:00:00.000Z",
        markdownMode: true,
        text: "one\n\ntwo \n",
        media: [{ ...first, previewUrl: "p", url: "u", accountId: "2" }, second],
    };

    assert(sameContent(same, base));
    assert(sameContent(base, same));
});

Deno.test("a change to anything an edit sends is a change", () => {
    const changed: Partial<Draft>[] = [
        { text: "one\ntwo" },
        { text: " one\n\ntwo" },
        { text: "" },
        { spoiler: "Food" },
        { sensitive: true },
        { language: "en" },
        { media: [first] },
        { media: [first, second, media("c")] },
        { media: [second, first] },
        { media: [first, media("c")] },
        { media: [{ ...first, description: "B" }, second] },
        { media: [{ ...first, focus: { x: 0.5, y: 0.5 } }, second] },
        { media: [{ ...first, focus: { x: 0, y: 0 } }, second] },
        { media: [first, { ...second, focus: { x: 0, y: 0 } }] },
    ];

    for (const fields of changed) {
        assert(!sameContent({ ...base, ...fields }, base), JSON.stringify(fields));
        assert(!sameContent(base, { ...base, ...fields }), JSON.stringify(fields));
    }
});

Deno.test("an edit sends Markdown, the warning, the mark and every attachment", () => {
    const edited = { ...base, spoiler: "Food", sensitive: true, language: "he" };

    assertEquals(toStatusUpdate(edited), {
        status: "one\n\ntwo",
        content_type: "text/markdown",
        spoiler_text: "Food",
        sensitive: true,
        language: "he",
        media_ids: ["a", "b"],
        media_attributes: [
            { id: "a", description: "A", focus: "0,0.5" },
            { id: "b", description: "" },
        ],
    });
});

Deno.test("an edit that empties things says so, and never sends a poll", () => {
    const edited = draft({ poll: { options: ["a", "b"], expiresIn: 300, multiple: false } });

    assertEquals(toStatusUpdate(edited), {
        status: "",
        content_type: "text/markdown",
        spoiler_text: "",
        sensitive: false,
        media_ids: [],
        media_attributes: [],
    });
});

Deno.test("the server accepts the request, with a focus point or without one", () => {
    const schema = StatusUpdate({
        attachments: 4,
        media_description: 1500,
        poll_option: 50,
        poll_options: 4,
        poll_min_seconds: 300,
        poll_max_seconds: 604_800,
        display_name: 30,
        note: 500,
        fields: 4,
        field_name: 255,
        field_value: 255,
    });

    assert(schema.safeParse(toStatusUpdate(base)).success);
});

Deno.test("an edit needs text, media or a quote, and a poll doesn't count", () => {
    const poll = { options: ["a", "b"], expiresIn: 300, multiple: false };

    assert(!canSave(draft(), limits));
    assert(!canSave(draft({ text: " \n\t " }), limits));
    assert(!canSave(draft({ spoiler: "Food" }), limits));
    assert(!canSave(draft({ poll }), limits));
    assert(canSave(draft({ text: "a" }), limits));
    assert(canSave(draft({ media: [media("a")] }), limits));
    assert(canSave(draft({ quotedStatusId: "1" }), limits));
    assert(canSave(draft({ text: "a", poll }), limits));
});

Deno.test("an edit keeps within the character and attachment limits", () => {
    const small = { ...limits, characters: 4, mediaAttachments: 1 };

    assert(canSave(draft({ text: "😀😀👨‍👩‍👧a" }), small));
    assert(!canSave(draft({ text: "abcde" }), small));
    assert(canSave(draft({ text: "ab", spoiler: "cd" }), small));
    assert(!canSave(draft({ text: "ab", spoiler: "cde" }), small));
    assert(canSave(draft({ media: [media("a")] }), small));
    assert(!canSave(draft({ media: [media("a"), media("b")] }), small));
});
