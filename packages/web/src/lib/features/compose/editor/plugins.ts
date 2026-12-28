/**
 * The plugins of a composer's editor: history, Markdown-style input rules and key bindings.
 * @module
 */
import { baseKeymap, chainCommands, exitCode } from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import {
    InputRule,
    inputRules,
    textblockTypeInputRule,
    undoInputRule,
    wrappingInputRule,
} from "prosemirror-inputrules";
import { keymap } from "prosemirror-keymap";
import type { MarkType } from "prosemirror-model";
import { splitListItem } from "prosemirror-schema-list";
import { type Command, Plugin, TextSelection } from "prosemirror-state";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";
import {
    insertBreak,
    insertRuleInto,
    toggleCode,
    toggleEm,
    toggleStrike,
    toggleStrong,
} from "./commands.ts";
import { schema } from "./schema.ts";
import { type SuggestionKeyEvent, type SuggestionMatch, suggestPlugin } from "./suggest.ts";

const { marks, nodes } = schema;

/** What the composer's editor leaves to the page around it. */
export type ComposerOptions = {
    /** Called on Mod-Enter. Returns whether it took the key. */
    onSubmit?: () => boolean;
    /** Called on Mod-k. The key is always taken, so the browser's own shortcut doesn't open. */
    onLink?: () => void;
    /**
     * Called on every key pressed while a suggestion shows, before the editor's own keys. Returns
     * whether it took the key.
     */
    onSuggestionKey?: (event: SuggestionKeyEvent, match: SuggestionMatch) => boolean;
};

/** What an empty line says about block commands. */
export const commandHint = "Type / for headings, lists, code and more";

/** A rule that gives the text between two delimiters of `length` characters a mark once the closing one is typed. */
const markRule = (pattern: RegExp, length: number, type: MarkType): InputRule =>
    new InputRule(pattern, (state, match, start, end) => {
        const tr = state.tr;

        // The closing delimiter is one character short: the last one is the key being pressed.
        tr.delete(end - (length - 1), end);
        tr.delete(start, start + length);
        tr.addMark(start, start + match[1].length, type.create());
        tr.removeStoredMark(type);

        return tr;
    });

const rules = [
    textblockTypeInputRule(/^(#{1,3})\s$/, nodes.heading, (match) => ({ level: match[1].length })),
    wrappingInputRule(/^\s*>\s$/, nodes.blockquote),
    wrappingInputRule(/^\s*[-*]\s$/, nodes.bullet_list),
    wrappingInputRule(
        /^(\d+)\.\s$/,
        nodes.ordered_list,
        (match) => ({ order: Number(match[1]) }),
        (match, node) => node.childCount + node.attrs.order === Number(match[1]),
    ),
    textblockTypeInputRule(/^```$/, nodes.code_block),
    new InputRule(
        /^---$/,
        (state, _match, start, end) => insertRuleInto(state.tr.delete(start, end)),
    ),
    markRule(/(?<![*\w])\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, 2, marks.strong),
    markRule(/(?<![~\w])~~([^~\s](?:[^~]*[^~\s])?)~~$/, 2, marks.strike),
    markRule(/(?<![*\w])\*([^*\s](?:[^*]*[^*\s])?)\*$/, 1, marks.em),
    markRule(/(?<!`)`([^`]+)`$/, 1, marks.code),
];

// Shift-Enter always counts as handled, or the browser would split the block instead.
const shiftEnter: Command = (state, dispatch, view) => {
    chainCommands(exitCode, insertBreak)(state, dispatch, view);

    return true;
};

/**
 * Marks the empty top-level paragraph that holds the cursor with the hint, unless it is the whole
 * document or an input method is composing in it.
 */
const hintPlugin = (): Plugin => {
    let editor: EditorView | undefined;

    return new Plugin({
        view: (view) => {
            editor = view;

            return {
                destroy: () => {
                    editor = undefined;
                },
            };
        },
        props: {
            decorations: ({ doc, selection }) => {
                if (editor?.composing) return null;
                if (!(selection instanceof TextSelection) || !selection.$cursor) return null;

                const { $cursor } = selection;
                const { parent } = $cursor;
                if (
                    $cursor.depth !== 1 || parent.type !== nodes.paragraph ||
                    parent.content.size > 0 || doc.childCount === 1
                ) return null;

                return DecorationSet.create(doc, [
                    Decoration.node($cursor.before(), $cursor.after(), {
                        class: "editor__hint",
                        "data-hint": commandHint,
                    }),
                ]);
            },
        },
    });
};

/** The plugins for an editor state of the composer's schema. */
export const composerPlugins = (options: ComposerOptions = {}): Plugin[] => [
    history(),
    inputRules({ rules }),
    suggestPlugin(options.onSuggestionKey),
    hintPlugin(),
    keymap({
        "Mod-b": toggleStrong,
        "Mod-i": toggleEm,
        "Mod-e": toggleCode,
        "Mod-Shift-x": toggleStrike,
        "Mod-k": () => {
            options.onLink?.();

            return true;
        },
        "Mod-z": undo,
        "Mod-Shift-z": redo,
        "Mod-y": redo,
        "Backspace": undoInputRule,
        "Enter": splitListItem(nodes.list_item),
        "Shift-Enter": shiftEnter,
        "Mod-Enter": () => options.onSubmit?.() ?? false,
    }),
    keymap(baseKeymap),
];
