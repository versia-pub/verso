/**
 * The formatting commands and queries behind the composer's bubble and inserter.
 * @module
 */
import { setBlockType, toggleMark, wrapIn } from "prosemirror-commands";
import type { Attrs, MarkType, NodeType } from "prosemirror-model";
import { liftListItem, wrapInList } from "prosemirror-schema-list";
import {
    type Command,
    type EditorState,
    Selection,
    TextSelection,
    type Transaction,
} from "prosemirror-state";
import { liftTarget } from "prosemirror-transform";
import { schema } from "./schema.ts";

const { marks, nodes } = schema;

type Dispatch = (tr: Transaction) => void;

/** Which list a command works on. */
export type ListKind = "bullet" | "ordered";

export const toggleStrong: Command = toggleMark(marks.strong);
export const toggleEm: Command = toggleMark(marks.em);
export const toggleStrike: Command = toggleMark(marks.strike);
export const toggleCode: Command = toggleMark(marks.code);

/** Whether `type` applies to the whole selection, or is stored for the next typed text. */
export const markActive = (state: EditorState, type: MarkType): boolean => {
    const { $from, from, to, empty } = state.selection;

    return empty
        ? Boolean(type.isInSet(state.storedMarks ?? $from.marks()))
        : state.doc.rangeHasMark(from, to, type);
};

/** The selection with its ends in text, as select-all puts them outside every block. */
const inText = (state: EditorState): Selection => {
    const { from, to } = state.selection;

    return TextSelection.between(state.doc.resolve(from), state.doc.resolve(to));
};

/** Whether the selection sits inside a `type` node, with these attributes if given. */
export const blockActive = (state: EditorState, type: NodeType, attrs?: Attrs): boolean => {
    const { $from, to } = inText(state);

    for (let depth = $from.depth; depth > 0; depth--) {
        const node = $from.node(depth);
        const matches = node.type === type &&
            Object.entries(attrs ?? {}).every(([name, value]) => node.attrs[name] === value);

        if (matches && to <= $from.end(depth)) {
            return true;
        }
    }

    return false;
};

/**
 * Deletes `from` to `to`, then runs `command` on what is left, as one transaction so a single undo
 * brings the deleted text back.
 */
export const afterDeleting =
    (from: number, to: number, command: Command): Command => (state, dispatch) => {
        const tr = state.tr.delete(from, to);
        let rest: Transaction | undefined;

        if (!command(state.apply(tr), (next) => (rest = next))) return false;

        if (dispatch) {
            for (const step of rest?.steps ?? []) tr.step(step);
            if (rest !== undefined) {
                tr.setSelection(Selection.fromJSON(tr.doc, rest.selection.toJSON()));
                if (rest.scrolledIntoView) tr.scrollIntoView();
            }
            dispatch(tr);
        }

        return true;
    };

/** The position before the top-level paragraph that is empty and holds the cursor, if there is one. */
export const emptyParagraphAt = (state: EditorState): number | undefined => {
    const { selection } = state;
    if (!(selection instanceof TextSelection) || !selection.$cursor) return undefined;

    const { $cursor } = selection;

    return $cursor.depth === 1 && $cursor.parent.type === nodes.paragraph &&
            $cursor.parent.content.size === 0
        ? $cursor.before()
        : undefined;
};

/** The address of the link under the selection, if any. */
export const linkAt = (state: EditorState): string | undefined => {
    const { $from, from, to, empty } = state.selection;

    if (empty) {
        return marks.link.isInSet(state.storedMarks ?? $from.marks())?.attrs.href;
    }

    let href: string | undefined;
    state.doc.nodesBetween(from, to, (node) => {
        href ??= marks.link.isInSet(node.marks)?.attrs.href;
    });

    return href;
};

const linkSchemes = new Set(["http:", "https:", "mailto:"]);

/** Makes the selected text a link to `href`. Does nothing for an empty selection or an address that isn't http, https or mailto. */
export const setLink = (href: string): Command => (state, dispatch) => {
    const address = href.trim();

    if (
        state.selection.empty || !URL.canParse(address) ||
        !linkSchemes.has(new URL(address).protocol)
    ) {
        return false;
    }

    if (dispatch) {
        const tr = state.tr;
        for (const { $from, $to } of state.selection.ranges) {
            tr.addMark($from.pos, $to.pos, marks.link.create({ href: address }));
        }
        dispatch(tr.scrollIntoView());
    }

    return true;
};

/** Takes the link off the selected text. Does nothing for an empty selection. */
export const removeLink = (state: EditorState, dispatch?: Dispatch): boolean => {
    if (state.selection.empty) {
        return false;
    }

    if (dispatch) {
        const tr = state.tr;
        for (const { $from, $to } of state.selection.ranges) {
            tr.removeMark($from.pos, $to.pos, marks.link);
        }
        dispatch(tr);
    }

    return true;
};

/** Changes the selected textblocks to `type`, keeping line breaks as spaces where the new type has none. */
const setBlock = (type: NodeType, attrs?: Attrs): Command => (state, dispatch) => {
    if (!setBlockType(type, attrs)(state)) {
        return false;
    }

    if (dispatch) {
        const { from, to, $from, $to } = state.selection;
        const tr = state.tr;

        state.doc.nodesBetween($from.start(), $to.end(), (node, pos) => {
            if (node.type === nodes.hard_break) {
                tr.replaceWith(pos, pos + 1, schema.text(" "));
            }
        });
        dispatch(tr.setBlockType(from, to, type, attrs).scrollIntoView());
    }

    return true;
};

/** Turns the selected paragraphs into headings of `level`, or back into paragraphs if they are. */
export const toggleHeading = (level: number): Command => (state, dispatch) =>
    blockActive(state, nodes.heading, { level })
        ? setBlock(nodes.paragraph)(state, dispatch)
        : setBlock(nodes.heading, { level })(state, dispatch);

/** Turns the selected textblocks into a code block, keeping line breaks as spaces. */
export const setCodeBlock: Command = setBlock(nodes.code_block);

/** Wraps the selection in a quote, or lifts the whole quote it is in out. */
export const toggleBlockquote = (state: EditorState, dispatch?: Dispatch): boolean => {
    const { $from, to } = inText(state);

    for (let depth = $from.depth; depth > 0; depth--) {
        if ($from.node(depth).type !== nodes.blockquote || to > $from.end(depth)) {
            continue;
        }

        const range = state.doc.resolve($from.start(depth)).blockRange(
            state.doc.resolve($from.end(depth)),
        );
        const target = range && liftTarget(range);

        if (!range || target === null) {
            return false;
        }
        if (dispatch) {
            dispatch(state.tr.lift(range, target).scrollIntoView());
        }

        return true;
    }

    return wrapIn(nodes.blockquote)(state, dispatch);
};

/** Makes the selection a list of `kind`, turns the list it is in into one, or lifts it out of that kind. */
export const toggleList = (kind: ListKind): Command => (state, dispatch) => {
    const type = kind === "bullet" ? nodes.bullet_list : nodes.ordered_list;
    const { $from } = state.selection;

    for (let depth = $from.depth; depth > 0; depth--) {
        const list = $from.node(depth);

        if (list.type === type) {
            return liftListItem(nodes.list_item)(state, dispatch);
        }
        if (list.type === nodes.bullet_list || list.type === nodes.ordered_list) {
            if (dispatch) {
                dispatch(state.tr.setNodeMarkup($from.before(depth), type, null));
            }

            return true;
        }
    }

    return wrapInList(type)(state, dispatch);
};

/** Puts a horizontal rule in `tr` over the selection, with an empty paragraph to carry on in. */
export const insertRuleInto = (tr: Transaction): Transaction => {
    tr.replaceSelectionWith(nodes.horizontal_rule.create());

    if (tr.doc.lastChild?.type === nodes.horizontal_rule) {
        tr.insert(tr.doc.content.size, nodes.paragraph.create());
        tr.setSelection(TextSelection.near(tr.doc.resolve(tr.doc.content.size)));
    }

    return tr.scrollIntoView();
};

/** Replaces the selection with a horizontal rule. */
export const insertRule = (state: EditorState, dispatch?: Dispatch): boolean => {
    if (dispatch) {
        dispatch(insertRuleInto(state.tr));
    }

    return true;
};

/** Inserts a line break, if the text around the selection can hold one. */
export const insertBreak = (state: EditorState, dispatch?: Dispatch): boolean => {
    const { $from, $to } = state.selection;

    if (!$from.parent.canReplaceWith($from.index(), $to.index(), nodes.hard_break)) {
        return false;
    }
    if (dispatch) {
        dispatch(state.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView());
    }

    return true;
};
