import { assertEquals } from "@std/assert";
import { filterInserts, type InsertId, type InsertOptions, makeInserts } from "./inserts.ts";
import { schema } from "./editor/schema.ts";
import { stateFor } from "./editor/testing.ts";
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";

const options: InsertOptions = { poll: true, media: true, onPoll: () => {}, onMedia: () => {} };

const all = makeInserts(() => undefined, options);

const labelsFor = (query: string): string[] => filterInserts(all, query).map((item) => item.label);

Deno.test("the inserts come in order, with poll and media only when they apply", () => {
    const ids = (poll: boolean, media: boolean): InsertId[] =>
        makeInserts(() => undefined, { ...options, poll, media }).map((item) => item.id);

    assertEquals(ids(true, true), [
        "heading",
        "bullet",
        "ordered",
        "quote",
        "code",
        "poll",
        "media",
    ]);
    assertEquals(ids(false, true), ["heading", "bullet", "ordered", "quote", "code", "media"]);
    assertEquals(ids(true, false), ["heading", "bullet", "ordered", "quote", "code", "poll"]);
    assertEquals(ids(false, false), ["heading", "bullet", "ordered", "quote", "code"]);
});

Deno.test("an empty query finds every insert", () => {
    assertEquals(filterInserts(all, "").length, all.length);
    assertEquals(filterInserts(all, "  ").length, all.length);
});

Deno.test("a query is a prefix of a label word or a keyword, in any case", () => {
    assertEquals(labelsFor("h"), ["Heading"]);
    assertEquals(labelsFor("h1"), []);
    assertEquals(labelsFor("HEAD"), ["Heading"]);
    assertEquals(labelsFor("ul"), ["Bulleted list"]);
    assertEquals(labelsFor("bullet"), ["Bulleted list"]);
    assertEquals(labelsFor("ol"), ["Numbered list"]);
    assertEquals(labelsFor("num"), ["Numbered list"]);
    assertEquals(labelsFor("code"), ["Code block"]);
    assertEquals(labelsFor("pre"), ["Code block"]);
    assertEquals(labelsFor("block"), ["Quote", "Code block"]);
    assertEquals(labelsFor("quo"), ["Quote"]);
    for (const query of ["image", "photo", "video", "med"]) {
        assertEquals(labelsFor(query), ["Media"], query);
    }
    assertEquals(labelsFor("list"), ["Bulleted list", "Numbered list"]);
});

Deno.test("a query that is the middle of a word, or nothing's start, finds nothing", () => {
    assertEquals(labelsFor("ading"), []);
    assertEquals(labelsFor("zzz"), []);
    assertEquals(labelsFor("headings"), []);
});

Deno.test("inserts make the block they are named for", () => {
    const made = (id: InsertId): EditorState => {
        let state = stateFor("a", 2);
        const view = {
            get state() {
                return state;
            },
            dispatch: (tr) => {
                state = state.apply(tr);
            },
        } as EditorView;

        makeInserts(() => view, options).find((item) => item.id === id)?.run();

        return state;
    };

    assertEquals(made("heading").doc.firstChild?.attrs.level, 2);
    assertEquals(made("bullet").doc.firstChild?.type, schema.nodes.bullet_list);
    assertEquals(made("ordered").doc.firstChild?.type, schema.nodes.ordered_list);
    assertEquals(made("quote").doc.firstChild?.type, schema.nodes.blockquote);
    assertEquals(made("code").doc.firstChild?.type, schema.nodes.code_block);
});

Deno.test("an insert changes the block at the cursor of the view it is made for", () => {
    let state = stateFor("a", 2);
    const view = {
        get state() {
            return state;
        },
        dispatch: (tr) => {
            state = state.apply(tr);
        },
    } as EditorView;
    const run = (id: InsertId): void => {
        makeInserts(() => view, options).find((item) => item.id === id)?.run();
    };

    run("heading");
    assertEquals(state.doc.firstChild?.type, schema.nodes.heading);
    run("code");
    assertEquals(state.doc.firstChild?.type, schema.nodes.code_block);
});

Deno.test("poll and media call what the dialog gave", () => {
    const calls: string[] = [];
    const inserts = makeInserts(() => undefined, {
        ...options,
        onPoll: () => calls.push("poll"),
        onMedia: () => calls.push("media"),
    });

    for (const item of inserts) item.run();

    assertEquals(calls, ["poll", "media"]);
});
