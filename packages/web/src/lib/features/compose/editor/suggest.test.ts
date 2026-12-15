import { assertEquals, assertExists } from "@std/assert";
import type { EditorState } from "prosemirror-state";
import { TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { serializeMarkdown } from "./markdown.ts";
import { composerPlugins } from "./plugins.ts";
import { schema } from "./schema.ts";
import {
    acceptSuggestion,
    dismissSuggestion,
    suggestionAt,
    type SuggestionMatch,
    suggestPlugin,
} from "./suggest.ts";
import { apply, stateFor, typeText } from "./testing.ts";

const empty = (): EditorState => stateFor("", 1, 1, [suggestPlugin()]);

/** A state of `source` with the cursor at `cursor`, after a transaction so the plugin has looked. */
const settledAt = (source: string, cursor: number): EditorState => {
    const state = stateFor(source, cursor, cursor, [suggestPlugin()]);

    return state.apply(state.tr.setSelection(state.selection));
};

const typed = (text: string, state = empty()): SuggestionMatch | undefined =>
    suggestionAt(typeText(state, text));

const found = (state: EditorState): SuggestionMatch => {
    const match = suggestionAt(state);
    assertExists(match);

    return match;
};

/** The state after Escape. */
const dismissed = (state: EditorState): EditorState => {
    const next = apply(state, dismissSuggestion);
    assertExists(next);

    return next;
};

/** The state after accepting the match at the cursor with `text`. */
const accepted = (state: EditorState, text: string): EditorState => {
    const next = apply(state, acceptSuggestion(found(state), text));
    assertExists(next);

    return next;
};

type KeyEvent = Parameters<
    NonNullable<ReturnType<typeof suggestPlugin>["props"]["handleKeyDown"]>
>[1];

/** The state after the key, and whether a plugin took it. */
const press = (
    state: EditorState,
    key: string,
    init: Partial<KeyEvent> = {},
    composing = false,
): { handled: boolean; state: EditorState } => {
    let current = state;
    const view = {
        composing,
        get state() {
            return current;
        },
        dispatch: (tr) => {
            current = current.apply(tr);
        },
    } as EditorView;
    const event = { key, ...init } as KeyEvent;
    const handled = state.plugins.some((plugin) =>
        plugin.props.handleKeyDown?.call(plugin, view, event)
    );

    return { handled, state: current };
};

Deno.test("each trigger finds its query", () => {
    assertEquals(typed("hi @alice"), { kind: "mention", query: "alice", from: 4, to: 10 });
    assertEquals(typed("hi #cats"), { kind: "hashtag", query: "cats", from: 4, to: 9 });
    assertEquals(typed("hi :smi"), { kind: "emoji", query: "smi", from: 4, to: 8 });
});

Deno.test("a mention or an emoji trigger alone is a match with no query", () => {
    assertEquals(typed("@"), { kind: "mention", query: "", from: 1, to: 2 });
    assertEquals(typed(":"), { kind: "emoji", query: "", from: 1, to: 2 });
    assertEquals(typed("hi @"), { kind: "mention", query: "", from: 4, to: 5 });
    assertEquals(typed("hi :"), { kind: "emoji", query: "", from: 4, to: 5 });
});

Deno.test("a hashtag trigger alone has no query to find yet", () => {
    assertEquals(typed("#"), undefined);
    assertEquals(typed("hi #"), undefined);
});

Deno.test("a bare mention is found after a hard break but not after a letter", () => {
    const withBreak = (state: EditorState): EditorState => {
        const tr = state.tr.insert(2, schema.nodes.hard_break.create());

        return state.apply(tr.setSelection(TextSelection.create(tr.doc, 3)));
    };

    assertEquals(suggestionAt(typeText(withBreak(typeText(empty(), "a")), "@"))?.query, "");
    assertEquals(typed("a@"), undefined);
    assertEquals(typed("a/@"), undefined);
    assertEquals(typed("a@b.c@"), undefined);
});

Deno.test("a mention may have a partial domain", () => {
    assertEquals(typed("@alice@exa")?.query, "alice@exa");
    assertEquals(typed("@alice@")?.query, "alice@");
    assertEquals(typed("@Alice.b-c@ex.am")?.query, "Alice.b-c@ex.am");
});

Deno.test("a trigger straight after a letter, a slash or a colon is not one", () => {
    assertEquals(typed("a@b"), undefined);
    assertEquals(typed("x#y"), undefined);
    assertEquals(typed("a:bc"), undefined);
    assertEquals(typed("a/@b"), undefined);
    assertEquals(typed("a/#b"), undefined);
    assertEquals(typed("::bc"), undefined);
    assertEquals(typed("(#b"), { kind: "hashtag", query: "b", from: 2, to: 4 });
    assertEquals(typed("a)#b"), undefined);
});

Deno.test("an emoji may have one character or none after the colon", () => {
    assertEquals(typed(":a")?.query, "a");
    assertEquals(typed(":ab")?.query, "ab");
    assertEquals(typed(":+1")?.query, "+1");
});

Deno.test("a colon after a letter or a digit, or before a closing bracket, is not an emoji", () => {
    assertEquals(typed("Note:"), undefined);
    assertEquals(typed("10:"), undefined);
    assertEquals(typed("10:30"), undefined);
    assertEquals(typed("https://example.com"), undefined);
    assertEquals(typed(":)"), undefined);
    assertEquals(typed("hi :("), undefined);
    assertEquals(typed("hi :-"), undefined);
});

Deno.test("a bare trigger is not found in inline code or in a link", () => {
    for (
        const mark of [
            schema.marks.code.create(),
            schema.marks.link.create({ href: "https://a.b" }),
        ]
    ) {
        const state = empty();
        const tr = state.tr.insertText("@", 1).addMark(1, 2, mark);
        const marked = state.apply(tr.setSelection(TextSelection.create(tr.doc, 2)));

        assertEquals(suggestionAt(marked), undefined);
    }
});

Deno.test("a match ends at a space", () => {
    assertEquals(typed("@alice "), undefined);
});

Deno.test("there is no match in a code block or in inline code", () => {
    const block = typeText(stateFor("", 1, 1, composerPlugins()), "```@al");

    assertEquals(block.doc.firstChild?.type.name, "code_block");
    assertEquals(suggestionAt(block), undefined);

    const state = empty();
    const code = state.tr.insertText("@al", 1).addMark(1, 4, schema.marks.code.create());

    assertEquals(
        suggestionAt(state.apply(code.setSelection(TextSelection.create(code.doc, 4)))),
        undefined,
    );
});

Deno.test("there is no match in a link", () => {
    const state = settledAt("", 1);
    const tr = state.tr.insertText("@al", 1).addMark(
        1,
        4,
        schema.marks.link.create({ href: "https://example.com" }),
    );

    assertEquals(
        suggestionAt(state.apply(tr.setSelection(TextSelection.create(tr.doc, 4)))),
        undefined,
    );
});

Deno.test("there is no match with a selection", () => {
    const state = typeText(empty(), "@alice");
    const selected = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 2, 4)));

    assertEquals(suggestionAt(selected), undefined);
});

Deno.test("a match doesn't reach across a hard break", () => {
    const breakAt = (state: EditorState, pos: number): EditorState => {
        const tr = state.tr.insert(pos, schema.nodes.hard_break.create());

        return state.apply(tr.setSelection(TextSelection.create(tr.doc, pos + 1)));
    };

    assertEquals(suggestionAt(breakAt(typeText(empty(), "@al"), 4)), undefined);
    assertEquals(suggestionAt(typeText(breakAt(typeText(empty(), "@"), 2), "al")), undefined);
    assertEquals(suggestionAt(typeText(breakAt(typeText(empty(), "@"), 2), "@al"))?.query, "al");
});

Deno.test("a word character after the cursor stops the match", () => {
    const state = settledAt("@alice", 3);

    assertEquals(suggestionAt(state), undefined);
    assertEquals(suggestionAt(settledAt("@alice b", 7))?.query, "alice");
    assertEquals(suggestionAt(settledAt("@alice .", 7))?.query, "alice");
});

Deno.test("a match in the middle of a block is found at the cursor", () => {
    const state = settledAt("a #cat b", 7);

    assertEquals(suggestionAt(state), { kind: "hashtag", query: "cat", from: 3, to: 7 });
});

Deno.test("dismissing hides the match until a new trigger is typed", () => {
    const state = typeText(empty(), "@al");
    const hidden = dismissed(state);

    assertEquals(suggestionAt(hidden), undefined);
    assertEquals(suggestionAt(typeText(hidden, "ice")), undefined);
    assertEquals(suggestionAt(typeText(hidden, " @b"))?.query, "b");
    assertEquals(suggestionAt(typeText(hidden, " #b"))?.query, "b");
});

Deno.test("a dismissed match shows again after the trigger is deleted and typed again", () => {
    const hidden = dismissed(typeText(empty(), "@al"));
    const deleted = hidden.apply(hidden.tr.delete(1, 4));

    assertEquals(suggestionAt(typeText(deleted, "@a"))?.query, "a");
});

Deno.test("there is nothing to dismiss without a match", () => {
    assertEquals(apply(empty(), dismissSuggestion), undefined);
});

Deno.test("accepting replaces the match with the text and a space after it", () => {
    const state = typeText(empty(), "hi @al");
    const next = accepted(state, "@alice_b");

    assertEquals(serializeMarkdown(next.doc), "hi @alice_b");
    assertEquals(next.doc.textContent, "hi @alice_b ");
    assertEquals(next.selection.from, next.doc.content.size - 1);
    assertEquals(suggestionAt(next), undefined);
});

Deno.test("accepting before a space moves the cursor past it", () => {
    const state = settledAt("@al b", 4);
    const next = accepted(state, "@alice");

    assertEquals(next.doc.textContent, "@alice b");
    assertEquals(next.selection.from, 8);
    assertEquals(next.doc.textBetween(next.selection.from, next.selection.from + 1), "b");
});

Deno.test("accepting an emoji puts it where the shortcode was, with no space after", () => {
    const state = typeText(empty(), ":thumbsu");
    const next = accepted(state, "👍");

    assertEquals(next.doc.textContent, "👍");
    assertEquals(next.selection.from, 1 + "👍".length);
});

Deno.test("accepting a custom emoji spaces it only from a code right after it", () => {
    const alone = accepted(typeText(empty(), ":blo"), ":blob:");
    const beforeSpace = accepted(settledAt(":blo b", 5), ":blob:");
    const beforeCode = accepted(settledAt(":blo:cat:", 5), ":blob:");

    assertEquals(alone.doc.textContent, ":blob:");
    assertEquals(alone.selection.from, 1 + ":blob:".length);
    assertEquals(beforeSpace.doc.textContent, ":blob: b");
    assertEquals(beforeSpace.selection.from, 1 + ":blob:".length);
    assertEquals(beforeCode.doc.textContent, ":blob: :cat:");
    assertEquals(beforeCode.selection.from, 1 + ":blob: ".length);
});

Deno.test("accepting a match the cursor has left does nothing", () => {
    const state = typeText(empty(), "@al");
    const match = found(state);
    const moved = typeText(state, "i");

    assertEquals(apply(moved, acceptSuggestion(match, "@alice")), undefined);
    assertEquals(apply(empty(), acceptSuggestion(match, "@alice")), undefined);
    for (const stale of [{ kind: "hashtag" }, { query: "a" }, { from: match.from + 1 }] as const) {
        assertEquals(apply(state, acceptSuggestion({ ...match, ...stale }, "@alice")), undefined);
    }
});

Deno.test("without onKey, keys other than Escape go to the editor", () => {
    assertEquals(press(typeText(empty(), "@al"), "Enter").handled, false);
});

Deno.test("Escape hides the match and is taken only while one shows", () => {
    const state = typeText(empty(), "#ca");
    const { handled, state: next } = press(state, "Escape");

    assertEquals(handled, true);
    assertEquals(suggestionAt(next), undefined);
    assertEquals(press(next, "Escape").handled, false);
    assertEquals(press(empty(), "Escape").handled, false);
});

Deno.test("keys during an input method's composition are left to it", () => {
    const seen: string[] = [];
    const take = (event: { key: string }) => {
        seen.push(event.key);

        return true;
    };
    const state = typeText(stateFor("", 1, 1, [suggestPlugin(take)]), "@al");

    assertEquals(press(state, "Enter", {}, true).handled, false);
    assertEquals(press(state, "Escape", {}, true).handled, false);
    assertEquals(press(state, "Enter", { isComposing: true }).handled, false);
    assertEquals(press(state, "Enter", { keyCode: 229 }).handled, false);
    assertEquals(seen, []);
    assertEquals(suggestionAt(state)?.query, "al");
});

Deno.test("a dismissal follows its match when text before it changes", () => {
    const state = typeText(empty(), "x #ca");
    const dismissed = press(state, "Escape").state;
    const edited = dismissed.apply(dismissed.tr.insertText("yy", 1));

    assertEquals(suggestionAt(edited), undefined);
});

Deno.test("other keys go to onKey with the match while one shows", () => {
    const seen: [string, SuggestionMatch][] = [];
    const take = (event: { key: string }, match: SuggestionMatch) => {
        seen.push([event.key, match]);

        return event.key === "Tab";
    };
    const state = typeText(stateFor("", 1, 1, [suggestPlugin(take)]), "@al");

    assertEquals(press(state, "ArrowDown").handled, false);
    assertEquals(press(state, "Tab").handled, true);
    assertEquals(seen.map(([key]) => key), ["ArrowDown", "Tab"]);
    assertEquals(seen[0][1].query, "al");
    assertEquals(press(stateFor("", 1, 1, [suggestPlugin(take)]), "Tab").handled, false);
    assertEquals(seen.length, 2);
});

Deno.test("Enter reaches the popup before the editor's own keys, and leaves the block whole", () => {
    let seen: string | undefined;
    const plugins = composerPlugins({
        onSuggestionKey: (event) => {
            seen = event.key;

            return true;
        },
    });
    const state = typeText(stateFor("", 1, 1, plugins), "@al");
    const { handled, state: next } = press(state, "Enter");

    assertEquals(handled, true);
    assertEquals(seen, "Enter");
    assertEquals(next.doc.childCount, 1);
    assertEquals(press(typeText(state, " "), "Enter").state.doc.childCount, 2);
});

Deno.test("a slash and letters on a line of their own are a command", () => {
    const typedCommand = (text: string): SuggestionMatch | undefined =>
        suggestionAt(typeText(empty(), text));

    assertEquals(typedCommand("/"), { kind: "command", query: "", from: 1, to: 2 });
    assertEquals(typedCommand("/he"), { kind: "command", query: "he", from: 1, to: 4 });
    assertEquals(typedCommand("/é")?.query, "é");
});

Deno.test("a command needs the whole paragraph, with nothing but letters after the slash", () => {
    const typedCommand = (text: string): SuggestionMatch | undefined =>
        suggestionAt(typeText(empty(), text));

    assertEquals(typedCommand("a /"), undefined);
    assertEquals(typedCommand("a/b"), undefined);
    assertEquals(typedCommand("/a b"), undefined);
    assertEquals(typedCommand("/a1"), undefined);
    assertEquals(typedCommand("//"), undefined);
    assertEquals(typedCommand("/a "), undefined);
});

Deno.test("there is no command with the cursor before the end, in a code block or in code", () => {
    const before = settledAt("/he", 3);

    assertEquals(suggestionAt(before), undefined);

    const block = typeText(stateFor("", 1, 1, composerPlugins()), "```/he");

    assertEquals(block.doc.firstChild?.type.name, "code_block");
    assertEquals(suggestionAt(block), undefined);

    const state = empty();
    const code = state.tr.insertText("/he", 1).addMark(1, 4, schema.marks.code.create());

    assertEquals(
        suggestionAt(state.apply(code.setSelection(TextSelection.create(code.doc, 4)))),
        undefined,
    );
});

Deno.test("a command in a later paragraph is found there", () => {
    const state = settledAt("a", 2);
    const split = state.apply(state.tr.split(2));

    assertEquals(suggestionAt(typeText(split, "/co")), {
        kind: "command",
        query: "co",
        from: 4,
        to: 7,
    });
});

Deno.test("Escape hides a command until the slash is typed again, and the other kinds still work", () => {
    const state = typeText(empty(), "/he");
    const { handled, state: next } = press(state, "Escape");

    assertEquals(handled, true);
    assertEquals(suggestionAt(next), undefined);
    assertEquals(suggestionAt(typeText(next, "a")), undefined);

    const mention = typeText(empty(), "hi @al");

    assertEquals(suggestionAt(mention)?.kind, "mention");
});

Deno.test("there is no command with the cursor before the end of the paragraph", () => {
    assertEquals(suggestionAt(settledAt("/he world", 4)), undefined);
    assertEquals(suggestionAt(settledAt("/he", 3)), undefined);
});

Deno.test("there is no command in a heading or a code block", () => {
    const heading = settledAt("## /he", 4);

    assertEquals(heading.selection.$from.parent.type, schema.nodes.heading);
    assertEquals(suggestionAt(heading), undefined);

    const code = settledAt("```\n/he\n```", 4);

    assertEquals(code.selection.$from.parent.type, schema.nodes.code_block);
    assertEquals(suggestionAt(code), undefined);
});

Deno.test("there is no command in a paragraph inside a quote or a list item", () => {
    const quote = settledAt("> /he", 5);

    assertEquals(quote.selection.$from.parent.textContent, "/he");
    assertEquals(quote.selection.$from.depth, 2);
    assertEquals(suggestionAt(quote), undefined);

    const list = settledAt("- /he", 6);

    assertEquals(list.selection.$from.parent.textContent, "/he");
    assertEquals(list.selection.$from.depth, 3);
    assertEquals(suggestionAt(list), undefined);
});

Deno.test("content the editor starts with opens nothing until the user edits or moves", () => {
    const state = stateFor("@alice", undefined, undefined, [
        suggestPlugin(),
    ]);

    assertEquals(suggestionAt(state), undefined);
    assertEquals(suggestionAt(typeText(state, "x"))?.query, "alicex");

    const moved = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 4)));
    assertEquals(suggestionAt(moved), undefined);
    assertEquals(
        suggestionAt(moved.apply(moved.tr.setSelection(TextSelection.create(moved.doc, 7))))?.query,
        "alice",
    );
});

Deno.test("after a quiet start, Escape still dismisses the match", () => {
    const state = typeText(
        stateFor("@alice", undefined, undefined, [suggestPlugin()]),
        "x",
    );

    assertEquals(suggestionAt(state)?.query, "alicex");

    const { handled, state: next } = press(state, "Escape");

    assertEquals(handled, true);
    assertEquals(suggestionAt(next), undefined);
});

Deno.test("a command in the starting content is held back too", () => {
    const state = stateFor("/he", undefined, undefined, [
        suggestPlugin(),
    ]);

    assertEquals(suggestionAt(state), undefined);
    assertEquals(suggestionAt(typeText(state, "l"))?.kind, "command");
});

Deno.test("starting content with no match leaves a typed trigger working", () => {
    const state = stateFor("hello ", 7, 7, [
        suggestPlugin(),
    ]);

    assertEquals(suggestionAt(state), undefined);
    assertEquals(suggestionAt(typeText(state, "@al"))?.query, "al");
});
