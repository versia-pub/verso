import { assert, assertEquals } from "@std/assert";
import type { Node } from "prosemirror-model";
import { EditorState, type Plugin, TextSelection } from "prosemirror-state";
import { DecorationSet, type EditorView } from "prosemirror-view";
import { serializeMarkdown } from "./markdown.ts";
import { commandHint, composerPlugins } from "./plugins.ts";
import { schema } from "./schema.ts";
import { stateFor, typeText } from "./testing.ts";

const empty = (options?: Parameters<typeof composerPlugins>[0]): EditorState =>
    stateFor("", 1, 1, composerPlugins(options));

const typed = (text: string): string => serializeMarkdown(typeText(empty(), text).doc);

type Key = { key: string; ctrlKey?: boolean; shiftKey?: boolean };
type KeyEvent = Parameters<NonNullable<Plugin["props"]["handleKeyDown"]>>[1];

/** The state after the key, and whether a plugin took it. */
const press = (
    state: EditorState,
    init: Key,
): { handled: boolean; state: EditorState } => {
    let current = state;
    const view = {
        get state() {
            return current;
        },
        dispatch: (tr) => {
            current = current.apply(tr);
        },
    } as EditorView;
    const event = {
        altKey: false,
        metaKey: false,
        ctrlKey: false,
        shiftKey: false,
        ...init,
    } as KeyEvent;
    const handled = state.plugins.some((plugin) =>
        plugin.props.handleKeyDown?.call(plugin, view, event)
    );

    return { handled, state: current };
};

Deno.test("typing a heading prefix makes a heading of that level", () => {
    assertEquals(typed("# a"), "# a");
    assertEquals(typed("## a"), "## a");
    assertEquals(typed("### a"), "### a");
    assertEquals(typeText(empty(), "## ").doc.firstChild?.attrs.level, 2);
});

Deno.test("four hashes stay text", () => {
    assertEquals(typeText(empty(), "#### a").doc.firstChild?.type.name, "paragraph");
});

Deno.test("typing a quote, bullet or number prefix wraps the paragraph", () => {
    assertEquals(typed("> a"), "> a");
    assertEquals(typed("- a"), "- a");
    assertEquals(typed("* a"), "- a");
    assertEquals(typed("1. a"), "1. a");
    assertEquals(typed("3. a"), "3. a");
});

Deno.test("typing three backticks makes a code block that keeps what is typed in it", () => {
    const state = typeText(empty(), "```*a* # b");

    assertEquals(state.doc.firstChild?.type.name, "code_block");
    assertEquals(state.doc.textContent, "*a* # b");
});

Deno.test("typing three dashes makes a rule and leaves a paragraph to carry on in", () => {
    const state = typeText(empty(), "---x");

    assertEquals(state.doc.child(0).type.name, "horizontal_rule");
    assertEquals(state.doc.child(1).textContent, "x");
});

Deno.test("dashes after other text stay text", () => {
    assertEquals(typed("a ---"), "a ---");
});

Deno.test("typing a closing delimiter applies the mark and drops the delimiters", () => {
    assertEquals(typed("**bold**"), "**bold**");
    assertEquals(typed("*italic*"), "*italic*");
    assertEquals(typed("~~gone~~"), "~~gone~~");
    assertEquals(typed("`code`"), "`code`");
    assertEquals(typeText(empty(), "a *b*").doc.textContent, "a b");
    assertEquals(typeText(empty(), "**b**").doc.textContent, "b");
});

Deno.test("text typed after a mark rule is not marked", () => {
    const doc = typeText(empty(), "*a* b").doc;

    assertEquals(doc.firstChild?.child(0).marks.length, 1);
    assertEquals(doc.firstChild?.child(1).marks.length, 0);
});

Deno.test("delimiters that would not read as Markdown stay text", () => {
    assertEquals(typeText(empty(), "2*3*4").doc.textContent, "2*3*4");
    assertEquals(typeText(empty(), "* a *").doc.textContent, "a *");
    assertEquals(typeText(empty(), "a * b * c").doc.textContent, "a * b * c");
});

Deno.test("backspace after a rule undoes it", () => {
    const state = typeText(empty(), "## ");
    const { handled, state: after } = press(state, { key: "Backspace" });

    assert(handled);
    assertEquals(after.doc.firstChild?.type.name, "paragraph");
    assertEquals(after.doc.textContent, "## ");
});

Deno.test("keys toggle marks", () => {
    const selected = stateFor("hello", 1, 6, composerPlugins());

    for (
        const [init, markdown] of [
            [{ key: "b", ctrlKey: true }, "**hello**"],
            [{ key: "i", ctrlKey: true }, "*hello*"],
            [{ key: "e", ctrlKey: true }, "`hello`"],
            [{ key: "x", ctrlKey: true, shiftKey: true }, "~~hello~~"],
        ] as const
    ) {
        const { handled, state } = press(selected, init);

        assert(handled);
        assertEquals(serializeMarkdown(state.doc), markdown);
    }
});

Deno.test("undo and redo keys step through typing", () => {
    const typedState = typeText(empty(), "ab");
    const undone = press(typedState, { key: "z", ctrlKey: true });
    const redone = press(undone.state, { key: "z", ctrlKey: true, shiftKey: true });
    const redoneByY = press(undone.state, { key: "y", ctrlKey: true });

    assertEquals(undone.state.doc.textContent, "");
    assertEquals(redone.state.doc.textContent, "ab");
    assertEquals(redoneByY.state.doc.textContent, "ab");
});

Deno.test("shift-enter inserts a line break and enter splits the paragraph", () => {
    const state = typeText(empty(), "ab");

    assertEquals(
        press(state, { key: "Enter", shiftKey: true }).state.doc.firstChild?.lastChild?.type.name,
        "hard_break",
    );
    assertEquals(press(state, { key: "Enter" }).state.doc.childCount, 2);
});

Deno.test("shift-enter in a heading does nothing and does not split it", () => {
    const heading = typeText(empty(), "## ab");
    const { handled, state } = press(heading, { key: "Enter", shiftKey: true });

    assert(handled);
    assert(state.doc.eq(heading.doc));
});

Deno.test("enter in a list item adds an item and in an empty one leaves the list", () => {
    const item = typeText(empty(), "- a");
    const next = press(item, { key: "Enter" });
    const left = press(next.state, { key: "Enter" });

    assertEquals(next.state.doc.firstChild?.childCount, 2);
    assertEquals(left.state.doc.firstChild?.type.name, "bullet_list");
    assertEquals(left.state.doc.lastChild?.type.name, "paragraph");
});

Deno.test("mod-enter calls onSubmit and reports whether it was taken", () => {
    let calls = 0;
    const submitting = empty({ onSubmit: () => ++calls > 0 });
    const declining = empty({ onSubmit: () => false });

    assert(press(submitting, { key: "Enter", ctrlKey: true }).handled);
    assertEquals(calls, 1);
    assertEquals(press(declining, { key: "Enter", ctrlKey: true }).handled, false);
    assertEquals(press(empty(), { key: "Enter", ctrlKey: true }).handled, false);
});

Deno.test("mod-k calls onLink and is always taken", () => {
    let calls = 0;
    const linking = empty({ onLink: () => ++calls });

    const { handled } = press(linking, { key: "k", ctrlKey: true });

    assert(handled);
    assertEquals(calls, 1);
    assert(press(empty(), { key: "k", ctrlKey: true }).handled);
});

const { heading, paragraph } = schema.nodes;
const on = composerPlugins();

/** A state of `blocks`, with the cursor at `cursor`. */
const stateOf = (blocks: Node[], cursor: number, plugins: Plugin[] = on): EditorState => {
    const doc = schema.node("doc", null, blocks);

    return EditorState.create({ doc, plugins, selection: TextSelection.create(doc, cursor) });
};

/** The ranges and classes the plugins decorate in `state`. */
const hints = (state: EditorState): { from: number; to: number; class?: string }[] =>
    state.plugins.flatMap((plugin) => {
        const decorations = plugin.props.decorations?.call(plugin, state);

        return decorations instanceof DecorationSet
            ? decorations.find().map((found) => ({
                from: found.from,
                to: found.to,
                // The attributes of a node decoration, which the library keeps on its type.
                class:
                    (found as unknown as { type: { attrs: { class?: string } } }).type.attrs.class,
            }))
            : [];
    });

const text = paragraph.create(null, schema.text("a"));
const quote = (...blocks: Node[]): Node => schema.nodes.blockquote.create(null, blocks);

Deno.test("an empty paragraph with the cursor is hinted", () => {
    assertEquals(hints(stateOf([text, paragraph.create()], 4)), [
        { from: 3, to: 5, class: "editor__hint" },
    ]);
    assertEquals(commandHint, "Type / for headings, lists, code and more");
});

Deno.test("the hint is not shown when the whole document is empty", () => {
    assertEquals(hints(stateOf([paragraph.create()], 1)), []);
});

Deno.test("the hint is not shown away from the empty paragraph or in other blocks", () => {
    assertEquals(hints(stateOf([text, paragraph.create()], 1)), []);
    assertEquals(hints(stateOf([text, heading.create({ level: 2 })], 4)), []);
});

Deno.test("the hint follows a document that is a single quote only with its own empty paragraph after", () => {
    assertEquals(hints(stateOf([quote(text), paragraph.create()], 6)), [
        { from: 5, to: 7, class: "editor__hint" },
    ]);
});

Deno.test("the hint is not shown in an empty paragraph inside a quote or a list", () => {
    assertEquals(hints(stateOf([quote(text, paragraph.create())], 5)), []);

    const item = schema.nodes.list_item.create(null, paragraph.create());
    const list = schema.nodes.bullet_list.create(null, item);

    assertEquals(hints(stateOf([text, list], 6)), []);
});

Deno.test("the hint is not shown while an input method is composing", () => {
    const plugins = composerPlugins();
    const plugin = plugins.find((found) => found.spec.view !== undefined);
    const state = stateOf([text, paragraph.create()], 4, plugins);

    assertEquals(hints(state).length, 1);

    const attached = plugin?.spec.view?.({ composing: true } as EditorView);

    assertEquals(hints(state), []);

    attached?.destroy?.();

    assertEquals(hints(state).length, 1);
});
