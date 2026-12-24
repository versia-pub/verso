/**
 * Helpers for tests of the editor's commands and plugins, which run without a DOM.
 * @module
 */
import markdownIt from "markdown-it";
import { type Command, EditorState, type Plugin, TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { parseMarkdown, serializeMarkdown } from "./markdown.ts";

// The server's renderer, as `app/kernel/markup.ts` sets it up.
const server = markdownIt("default", { html: false, breaks: true, linkify: true }).disable("image");
server.validateLink = (url) => /^https?:\/\//i.test(url);

/** The HTML the server renders for `markdown`. */
export const serverHtml = (markdown: string): string => server.render(markdown);

/** The text the server's rendering of `markdown` shows, with a newline between blocks and at breaks. */
export const serverText = (markdown: string): string => {
    const blocks: string[] = [];

    for (const token of server.parse(markdown, {})) {
        if (token.type === "inline") {
            blocks.push(
                (token.children ?? []).map((child) =>
                    child.type.endsWith("break") ? "\n" : child.content
                ).join(""),
            );
        } else if (token.type === "fence" || token.type === "code_block") {
            blocks.push(token.content.replace(/\n$/, ""));
        }
    }

    return blocks.join("\n");
};

/** A state holding the Markdown `source`, with the selection from `from` to `to` (default the end). */
export const stateFor = (
    source: string,
    from?: number,
    to?: number,
    plugins: Plugin[] = [],
): EditorState => {
    const doc = parseMarkdown(source);
    const end = doc.content.size - 1;

    return EditorState.create({
        doc,
        plugins,
        selection: TextSelection.create(doc, from ?? end, to ?? from ?? end),
    });
};

/** The state after `command`, or undefined if it did not apply. */
export const apply = (state: EditorState, command: Command): EditorState | undefined => {
    let next: EditorState | undefined;
    const applied = command(state, (tr) => {
        next = state.apply(tr);
    });

    return applied ? next : undefined;
};

/** The Markdown of the document after `command`. */
export const markdownAfter = (state: EditorState, command: Command): string | undefined => {
    const next = apply(state, command);

    return next && serializeMarkdown(next.doc);
};

/** The state after typing `text` one character at a time, the way the browser reports it to the plugins. */
export const typeText = (state: EditorState, text: string): EditorState => {
    let current = state;

    for (const character of text) {
        const { from, to } = current.selection;
        const view = {
            composing: false,
            get state() {
                return current;
            },
            dispatch: (tr) => {
                current = current.apply(tr);
            },
        } as EditorView;

        const handled = current.plugins.some((plugin) =>
            plugin.props.handleTextInput?.call(plugin, view, from, to, character, () => current.tr)
        );
        if (!handled) {
            current = current.apply(current.tr.insertText(character, from, to));
        }
    }

    return current;
};
