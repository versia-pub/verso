/**
 * Finds the mention, hashtag or emoji being typed at the cursor, for the composer's autocomplete.
 * @module
 */
import type { ResolvedPos } from "prosemirror-model";
import {
    type Command,
    type EditorState,
    Plugin,
    PluginKey,
    TextSelection,
    type Transaction,
} from "prosemirror-state";
import type { EditorProps } from "prosemirror-view";
import { emojiInsertion } from "../emoji-insertion.ts";
import { schema } from "./schema.ts";

/**
 * What can be completed: a mention after `@`, a hashtag after `#`, an emoji after `:` or a block
 * command after `/` on a line of its own.
 */
export type SuggestionKind = "mention" | "hashtag" | "emoji" | "command";

/** The kinds that the server is searched for. */
export type SearchKind = Exclude<SuggestionKind, "command">;

/** A key press, as the editor reports it. */
export type SuggestionKeyEvent = Parameters<NonNullable<EditorProps["handleKeyDown"]>>[1];

/** The trigger and the text after it that the cursor is at the end of. */
export type SuggestionMatch = {
    readonly kind: SuggestionKind;
    /** What was typed after the trigger character. */
    readonly query: string;
    /** The position of the trigger character. */
    readonly from: number;
    /** The cursor. */
    readonly to: number;
};

// The server's patterns for these in `app/kernel/markup.ts`, with a mention's domain still partial.
// A mention or an emoji matches the bare trigger, so the list can open before anything is typed.
const patterns: readonly [SearchKind, RegExp][] = [
    [
        "mention",
        /(?<![\p{L}\p{N}_/])@((?:[a-z0-9_][a-z0-9_.-]*(?:@[\p{L}\p{N}.-]*)?)?)$/iu,
    ],
    ["hashtag", /(?<![\p{L}\p{M}\p{N}_/)])#([\p{L}\p{M}\p{N}_·‌]+)$/u],
    ["emoji", /(?<![\p{L}\p{N}:]):((?:[a-zA-Z0-9_+][a-zA-Z0-9_+-]*)?)$/u],
];

// Stands for a hard break in the text before the cursor, so a match can't reach across one.
const leaf = "￼";

const wordCharacter = /^[\p{L}\p{N}_]/u;

// A command is the whole paragraph: a slash and the letters of its name so far.
const commandPattern = /^\/(\p{L}*)$/u;

/** What the plugin looks for besides mentions, hashtags and emoji. */
export type SuggestOptions = {
    /** Whether a `/` on a line of its own starts a command. */
    commands?: boolean;
    /** Whether a match in the starting content stays hidden until the first edit or caret move. */
    quietStart?: boolean;
};

type State = {
    /** The match to show, if any. */
    readonly match?: SuggestionMatch;
    /** Where the match that Escape hid began. */
    readonly dismissed?: number;
};

const key = new PluginKey<State>("suggest");

/** The text of up to `length` code units after the cursor in its block. */
const textAfter = ($cursor: ResolvedPos, length: number): string =>
    $cursor.parent.textBetween(
        $cursor.parentOffset,
        Math.min($cursor.parentOffset + length, $cursor.parent.content.size),
    );

const matchAt = (state: EditorState, commands: boolean): SuggestionMatch | undefined => {
    const { selection } = state;
    if (!(selection instanceof TextSelection) || !selection.$cursor) return undefined;

    const { $cursor } = selection;
    const { parent, parentOffset } = $cursor;
    if (!parent.isTextblock || parent.type.spec.code) return undefined;

    if (wordCharacter.test(textAfter($cursor, 2))) return undefined;

    const before = parent.textBetween(0, parentOffset, undefined, leaf);
    const atEnd = parentOffset === parent.content.size;
    const candidates: [SuggestionKind, RegExp][] =
        commands && atEnd && $cursor.depth === 1 && parent.type === schema.nodes.paragraph
            ? [["command", commandPattern], ...patterns]
            : [...patterns];

    for (const [kind, pattern] of candidates) {
        const found = pattern.exec(before);
        if (!found) continue;

        const match = {
            kind,
            query: found[1],
            from: $cursor.pos - found[0].length,
            to: $cursor.pos,
        };
        const { doc } = state;
        if (doc.rangeHasMark(match.from, match.to, schema.marks.code)) return undefined;
        if (doc.rangeHasMark(match.from, match.to, schema.marks.link)) return undefined;

        return match;
    }

    return undefined;
};

/** The match the cursor is at the end of, unless Escape hid it. */
export const suggestionAt = (state: EditorState): SuggestionMatch | undefined =>
    key.getState(state)?.match;

/** Hides the match the cursor is at until another trigger is typed. */
export const dismissSuggestion = (
    state: EditorState,
    dispatch?: (tr: Transaction) => void,
): boolean => {
    if (!suggestionAt(state)) return false;
    dispatch?.(state.tr.setMeta(key, "dismiss"));

    return true;
};

/**
 * Replaces the typed match with `text` and a space, or just moves past the whitespace that
 * already follows. Does nothing if the cursor has left `match`.
 */
export const acceptSuggestion =
    (match: SuggestionMatch, text: string): Command => (state, dispatch) => {
        const current = suggestionAt(state);
        if (
            !current || current.kind !== match.kind || current.query !== match.query ||
            current.from !== match.from || current.to !== match.to
        ) return false;

        if (dispatch) {
            const after = textAfter(state.doc.resolve(match.to), 1);
            // An emoji gets no space after it, unless a custom one's code would touch a word.
            const inserted = match.kind === "emoji"
                ? emojiInsertion("", after, text, text.startsWith(":"))
                : /^\s/.test(after)
                ? text
                : `${text} `;
            const tr = state.tr.insertText(inserted, match.from, match.to);
            const end = match.from + (match.kind === "emoji" ? inserted.length : text.length + 1);

            dispatch(tr.setSelection(TextSelection.create(tr.doc, end)).scrollIntoView());
        }

        return true;
    };

/**
 * Tracks the match at the cursor. Escape hides it; `onKey` gets the other keys while it shows,
 * and returns whether it took one.
 */
export const suggestPlugin = (
    onKey?: (event: SuggestionKeyEvent, match: SuggestionMatch) => boolean,
    { commands = false, quietStart = false }: SuggestOptions = {},
): Plugin<State> =>
    new Plugin<State>({
        key,
        state: {
            init: (_config, state) => {
                const found = matchAt(state, commands);

                return quietStart ? {} : { match: found };
            },
            apply: (tr, value, _old, state) => {
                const dismiss = tr.getMeta(key) === "dismiss";
                if (!dismiss && !tr.docChanged && !tr.selectionSet) return value;

                const found = matchAt(state, commands);
                const kept = value.dismissed === undefined
                    ? undefined
                    : tr.mapping.map(value.dismissed);
                const dismissed = dismiss ? found?.from : found?.from === kept ? kept : undefined;

                return {
                    match: found && found.from !== dismissed ? found : undefined,
                    dismissed,
                };
            },
        },
        props: {
            handleKeyDown: (view, event) => {
                // Keys that pick an input method's candidate belong to it, not to the popup.
                if (view.composing || event.isComposing || event.keyCode === 229) return false;

                const match = suggestionAt(view.state);
                if (!match) return false;

                if (event.key === "Escape") return dismissSuggestion(view.state, view.dispatch);

                return onKey?.(event, match) ?? false;
            },
        },
    });
