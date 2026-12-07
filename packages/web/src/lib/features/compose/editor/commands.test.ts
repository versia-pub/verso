import { assert, assertEquals } from "@std/assert";
import { history, undo } from "prosemirror-history";
import { AllSelection, TextSelection } from "prosemirror-state";
import {
    afterDeleting,
    blockActive,
    emptyParagraphAt,
    insertBreak,
    insertRule,
    linkAt,
    markActive,
    removeLink,
    setCodeBlock,
    setLink,
    toggleBlockquote,
    toggleCode,
    toggleEm,
    toggleHeading,
    toggleList,
    toggleStrike,
    toggleStrong,
} from "./commands.ts";
import { schema } from "./schema.ts";
import { apply, markdownAfter, stateFor } from "./testing.ts";

// In "hello world" the text spans positions 1 to 12, and "world" is 7 to 12.

Deno.test("toggling a mark marks the selection and a second toggle removes it", () => {
    const state = stateFor("hello world", 7, 12);

    assertEquals(markdownAfter(state, toggleStrong), "hello **world**");
    assertEquals(markdownAfter(state, toggleEm), "hello *world*");
    assertEquals(markdownAfter(state, toggleStrike), "hello ~~world~~");
    assertEquals(markdownAfter(state, toggleCode), "hello `world`");
    assertEquals(markdownAfter(stateFor("hello **world**", 7, 12), toggleStrong), "hello world");
});

Deno.test("a mark is active over marked text and in the stored marks of a cursor", () => {
    const marked = stateFor("hello **world**", 7, 12);
    const plain = stateFor("hello **world**", 1, 5);

    assert(markActive(marked, schema.marks.strong));
    assert(!markActive(plain, schema.marks.strong));

    const cursor = apply(stateFor("hello", 6), toggleStrong);

    assert(cursor && markActive(cursor, schema.marks.strong));
    assert(!markActive(stateFor("hello", 6), schema.marks.strong));
});

Deno.test("a link is set on the selection and read back", () => {
    const state = stateFor("hello world", 7, 12);
    const linked = apply(state, setLink("https://a.example"));

    assert(linked);
    assertEquals(linkAt(linked), "https://a.example");
    assertEquals(
        markdownAfter(state, setLink("https://a.example")),
        "hello [world](https://a.example)",
    );
});

Deno.test("setting a link on an existing link changes its address", () => {
    const state = stateFor("[world](https://a.example)", 1, 6);

    assertEquals(markdownAfter(state, setLink("https://b.example")), "[world](https://b.example)");
});

Deno.test("setting or removing a link does nothing with an empty selection", () => {
    assertEquals(apply(stateFor("hello", 3), setLink("https://a.example")), undefined);
    assertEquals(apply(stateFor("[hello](https://a.example)", 3), removeLink), undefined);
});

Deno.test("removing a link keeps the text", () => {
    assertEquals(markdownAfter(stateFor("[world](https://a.example)", 1, 6), removeLink), "world");
});

Deno.test("a link is found from a cursor inside it but not outside it", () => {
    const source = "a [link](https://a.example) b";

    assertEquals(linkAt(stateFor(source, 5)), "https://a.example");
    assertEquals(linkAt(stateFor(source, 1)), undefined);
    assertEquals(linkAt(stateFor(source, 1, 5)), "https://a.example");
});

Deno.test("a paragraph becomes a heading, then a heading of another level, then a paragraph", () => {
    const state = stateFor("title", 2);

    assertEquals(markdownAfter(state, toggleHeading(2)), "## title");
    assertEquals(markdownAfter(stateFor("## title", 2), toggleHeading(3)), "### title");
    assertEquals(markdownAfter(stateFor("## title", 2), toggleHeading(2)), "title");
});

Deno.test("block activity looks at ancestors and attributes", () => {
    const heading = stateFor("## title", 2);

    assert(blockActive(heading, schema.nodes.heading));
    assert(blockActive(heading, schema.nodes.heading, { level: 2 }));
    assert(!blockActive(heading, schema.nodes.heading, { level: 3 }));
    assert(blockActive(stateFor("> a", 2), schema.nodes.blockquote));
    assert(!blockActive(stateFor("a", 1), schema.nodes.blockquote));
});

Deno.test("a selection that leaves a heading is not in the heading", () => {
    const source = "# a\n\nb";

    assert(blockActive(stateFor(source, 1, 2), schema.nodes.heading));
    assert(!blockActive(stateFor(source, 1, 4), schema.nodes.heading));
});

Deno.test("a quote is wrapped around a paragraph and lifted off again", () => {
    assertEquals(markdownAfter(stateFor("a", 1), toggleBlockquote), "> a");
    assertEquals(markdownAfter(stateFor("> a", 2), toggleBlockquote), "a");
});

Deno.test("a paragraph becomes a list of either kind", () => {
    assertEquals(markdownAfter(stateFor("a", 1), toggleList("bullet")), "- a");
    assertEquals(markdownAfter(stateFor("a", 1), toggleList("ordered")), "1. a");
});

Deno.test("toggling a list kind that the item is in lifts it out", () => {
    assertEquals(markdownAfter(stateFor("- a", 3), toggleList("bullet")), "a");
    assertEquals(markdownAfter(stateFor("1. a", 3), toggleList("ordered")), "a");
});

Deno.test("toggling the other list kind changes the list in place", () => {
    assertEquals(markdownAfter(stateFor("- a\n- b", 3), toggleList("ordered")), "1. a\n2. b");
    assertEquals(markdownAfter(stateFor("4. a\n5. b", 4), toggleList("bullet")), "- a\n- b");
});

Deno.test("a rule replaces the empty paragraph and leaves one to type in", () => {
    const next = apply(stateFor("", 1), insertRule);

    assert(next);
    assertEquals(next.doc.childCount, 2);
    assertEquals(next.doc.child(0).type.name, "horizontal_rule");
    assertEquals(next.doc.child(1).type.name, "paragraph");
    assert(next.selection instanceof TextSelection);
    assertEquals(next.selection.$from.parent, next.doc.child(1));
});

Deno.test("a rule goes between paragraphs when the cursor is in the first", () => {
    assertEquals(markdownAfter(stateFor("a\n\nb", 2), insertRule)?.includes("---"), true);
});

Deno.test("a heading made from a paragraph with line breaks turns them into spaces", () => {
    assertEquals(markdownAfter(stateFor("a\nb\nc", 2), toggleHeading(2)), "## a b c");
    assertEquals(markdownAfter(stateFor("a **b**\nc", 2), toggleHeading(1)), "# a **b** c");
});

Deno.test("a line break is inserted in a paragraph and refused in a heading", () => {
    assertEquals(markdownAfter(stateFor("ab", 2), insertBreak), "a\nb");
    assertEquals(apply(stateFor("## ab", 3), insertBreak), undefined);
});

Deno.test("lifting a quote takes out all of its paragraphs", () => {
    assertEquals(markdownAfter(stateFor("> a\n>\n> b", 2), toggleBlockquote), "a\n\nb");
    assertEquals(markdownAfter(stateFor("> a\n>\n> b", 6), toggleBlockquote), "a\n\nb");
    assertEquals(
        markdownAfter(stateFor("x\n\n> a\n>\n> b\n\ny", 5), toggleBlockquote),
        "x\n\na\n\nb\n\ny",
    );
});

Deno.test("with everything selected, a quote shows as on and a second toggle lifts it", () => {
    const state = stateFor("> a\n>\n> b");
    const all = state.apply(state.tr.setSelection(new AllSelection(state.doc)));

    assert(blockActive(all, schema.nodes.blockquote));
    assertEquals(markdownAfter(all, toggleBlockquote), "a\n\nb");
});

Deno.test("a link needs an absolute http, https or mailto address", () => {
    const state = stateFor("hello world", 7, 12);

    for (
        const href of [
            "",
            "   ",
            "example.com",
            "/path",
            "javascript:alert(1)",
            "ftp://a.example",
            "https://",
        ]
    ) {
        assertEquals(apply(state, setLink(href)), undefined, href);
    }
    for (const href of ["http://a.example", "https://a.example/x?y=1", "mailto:a@a.example"]) {
        assert(apply(state, setLink(href)), href);
    }
    assertEquals(
        markdownAfter(state, setLink("  https://a.example ")),
        "hello [world](https://a.example)",
    );
});

Deno.test("a paragraph becomes a code block, and a heading too, keeping its text", () => {
    assertEquals(markdownAfter(stateFor("a *b*", 2), setCodeBlock), "```\na b\n```");
    assertEquals(markdownAfter(stateFor("## a", 2), setCodeBlock), "```\na\n```");
});

Deno.test("a line break in the paragraph becomes a space in the code block", () => {
    assertEquals(markdownAfter(stateFor("a\\\nb", 2), setCodeBlock), "```\na b\n```");
});

Deno.test("only the paragraph at the cursor becomes a code block", () => {
    assertEquals(markdownAfter(stateFor("a\n\nb", 4), setCodeBlock), "a\n\n```\nb\n```");
});

Deno.test("a code block can't be made of one that already is", () => {
    assertEquals(apply(stateFor("```\na\n```", 2), setCodeBlock), undefined);
});

Deno.test("an empty paragraph holding the cursor at the top level has a position", () => {
    const doc = stateFor("a", 2);
    const empty = doc.apply(doc.tr.split(2));

    assertEquals(emptyParagraphAt(empty), 3);
    assertEquals(emptyParagraphAt(stateFor("a\n\nb", 1)), undefined);
    assertEquals(emptyParagraphAt(stateFor("", 1, 1)), 0);
});

Deno.test("an empty paragraph in a quote or list, or an empty heading, has no position", () => {
    const quote = stateFor("> a", 2);
    const inQuote = quote.apply(quote.tr.split(2));

    assertEquals(inQuote.selection.$from.depth, 2);
    assertEquals(emptyParagraphAt(inQuote), undefined);

    const list = stateFor("- a", 4);
    const inList = list.apply(list.tr.split(4));

    assertEquals(inList.selection.$from.parent.content.size, 0);
    assertEquals(emptyParagraphAt(inList), undefined);

    const heading = stateFor("## a", 2);

    assertEquals(emptyParagraphAt(heading.apply(heading.tr.delete(1, 2))), undefined);
});

Deno.test("a range selection has no empty paragraph", () => {
    assertEquals(emptyParagraphAt(stateFor("a\n\nb", 1, 4)), undefined);
});

Deno.test("deleting text and running a command is one transaction that one undo takes back", () => {
    const state = stateFor("/he", 4, 4, [history()]);
    let dispatched = 0;
    let next = state;

    const applied = afterDeleting(1, 4, toggleHeading(2))(state, (tr) => {
        dispatched++;
        next = state.apply(tr);
    });

    assert(applied);
    assertEquals(dispatched, 1);
    assertEquals(next.doc.firstChild?.type, schema.nodes.heading);
    assertEquals(next.doc.textContent, "");

    const undone = apply(next, undo);

    assertEquals(undone?.doc.firstChild?.type, schema.nodes.paragraph);
    assertEquals(undone?.doc.textContent, "/he");
});

Deno.test("deleting text and wrapping in a list keeps the cursor in the new block", () => {
    const next = apply(stateFor("/he", 4, 4), afterDeleting(1, 4, toggleList("bullet")));

    assertEquals(next?.doc.firstChild?.type, schema.nodes.bullet_list);
    assertEquals(next?.doc.textContent, "");
    assertEquals(next?.selection.$from.parent.type, schema.nodes.paragraph);
    assertEquals(next?.selection.$from.depth, 3);
});

Deno.test("nothing is deleted when the command doesn't apply", () => {
    const state = stateFor("```\n/he\n```", 4, 4);

    assertEquals(state.doc.firstChild?.type, schema.nodes.code_block);
    assertEquals(apply(state, afterDeleting(1, 4, setCodeBlock)), undefined);
});
