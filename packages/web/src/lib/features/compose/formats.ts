import Bold from "@lucide/svelte/icons/bold";
import Code from "@lucide/svelte/icons/code";
import Heading2 from "@lucide/svelte/icons/heading-2";
import Italic from "@lucide/svelte/icons/italic";
import Link from "@lucide/svelte/icons/link";
import Quote from "@lucide/svelte/icons/quote";
import Strikethrough from "@lucide/svelte/icons/strikethrough";
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import type { Component } from "svelte";
import {
    blockActive,
    linkAt,
    markActive,
    removeLink,
    toggleBlockquote,
    toggleCode,
    toggleEm,
    toggleHeading,
    toggleStrike,
    toggleStrong,
} from "./editor/commands.ts";
import { schema } from "./editor/schema.ts";

/** A button of the format bubble. */
export type Format = {
    label: string;
    icon: Component<{ size?: number; "aria-hidden"?: "true" }>;
    pressed: (state: EditorState) => boolean;
    run: () => void;
};

const { marks, nodes } = schema;

/** Removes the link the selection is in, or else asks for an address with `openLink`. */
export const toggleLink = (view: EditorView, openLink: () => void): void => {
    if (linkAt(view.state) === undefined) openLink();
    else removeLink(view.state, view.dispatch);
};

/** The formats the bubble offers, acting on the view `getView` returns. `openLink` asks for an address. */
export const makeFormats = (
    getView: () => EditorView | undefined,
    openLink: () => void,
): readonly Format[] => {
    const apply = (
        command: (state: EditorState, dispatch: EditorView["dispatch"]) => boolean,
    ): void => {
        const view = getView();
        if (view !== undefined) command(view.state, view.dispatch);
    };

    return [
        {
            label: "Bold",
            icon: Bold,
            pressed: (state) => markActive(state, marks.strong),
            run: () => apply(toggleStrong),
        },
        {
            label: "Italic",
            icon: Italic,
            pressed: (state) => markActive(state, marks.em),
            run: () => apply(toggleEm),
        },
        {
            label: "Strikethrough",
            icon: Strikethrough,
            pressed: (state) => markActive(state, marks.strike),
            run: () => apply(toggleStrike),
        },
        {
            label: "Inline code",
            icon: Code,
            pressed: (state) => markActive(state, marks.code),
            run: () => apply(toggleCode),
        },
        {
            label: "Link",
            icon: Link,
            pressed: (state) => linkAt(state) !== undefined,
            run: () => {
                const view = getView();
                if (view !== undefined) toggleLink(view, openLink);
            },
        },
        {
            label: "Turn into heading",
            icon: Heading2,
            pressed: (state) => blockActive(state, nodes.heading, { level: 2 }),
            run: () => apply(toggleHeading(2)),
        },
        {
            label: "Turn into quote",
            icon: Quote,
            pressed: (state) => blockActive(state, nodes.blockquote),
            run: () => apply(toggleBlockquote),
        },
    ];
};
