<script lang="ts">
import { EditorState, Selection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { untrack } from "svelte";
import type { Attachment } from "svelte/attachments";
import { parseMarkdown, serializeMarkdown } from "./editor/markdown.ts";
import { composerPlugins } from "./editor/plugins.ts";
import { schema } from "./editor/schema.ts";
import type { SuggestionKeyEvent, SuggestionMatch } from "./editor/suggest.ts";
import "../../ui/status/status-html.css";

type Props = {
    /** The Markdown the editor starts with. Later changes to it are ignored; use `setMarkdown`. */
    initial?: string;
    /** The editor's accessible name. */
    label?: string;
    /** Shown while the editor is empty. */
    placeholder?: string;
    /** Called with the Markdown after each change the viewer makes. */
    onChange?: (markdown: string) => void;
    /** Called on Mod-Enter. Returns whether it took the key. */
    onSubmit?: () => boolean;
    /** Called on Mod-k, which the editor always takes. */
    onLink?: () => void;
    /** Called with the files pasted or dropped on the editor, which then don't insert anything. */
    onFiles?: (files: File[]) => void;
    /** Called on the keys pressed while a suggestion shows. Returns whether it took the key. */
    onSuggestionKey?: (event: SuggestionKeyEvent, match: SuggestionMatch) => boolean;
    /** The editor's view, once it is mounted. */
    view?: EditorView;
    /** The editor's state, which is replaced on every change. */
    editorState?: EditorState;
    /** Whether the editor has focus. */
    focused?: boolean;
};

let {
    initial = "",
    label = "Write a post",
    placeholder,
    onChange,
    onSubmit,
    onLink,
    onFiles,
    onSuggestionKey,
    view = $bindable(),
    editorState = $bindable(),
    focused = $bindable(false),
}: Props = $props();

const plugins = composerPlugins({
    onSubmit: () => onSubmit?.() ?? false,
    onLink: () => onLink?.(),
    onSuggestionKey: (event, match) => onSuggestionKey?.(event, match) ?? false,
});

const create = (markdown: string): EditorState => {
    const doc = parseMarkdown(markdown);

    return EditorState.create({ doc, selection: Selection.atEnd(doc), plugins });
};

const empty = $derived(
    editorState !== undefined && editorState.doc.childCount === 1 &&
        editorState.doc.child(0).type === schema.nodes.paragraph &&
        editorState.doc.child(0).content.size === 0,
);

/** Hands the files in `transfer` to `onFiles`, and returns whether there were any. */
const takeFiles = (transfer: DataTransfer | null): boolean => {
    const files = [...transfer?.files ?? []];
    if (onFiles === undefined || files.length === 0) return false;

    onFiles(files);

    return true;
};

/** Replaces the text and forgets the undo history. Doesn't call `onChange`. */
export const setMarkdown = (markdown: string): void => {
    if (view === undefined) return;

    editorState = create(markdown);
    view.updateState(editorState);
};

const attributes = $derived({
    class: "status-html",
    role: "textbox",
    "aria-multiline": "true",
    "aria-autocomplete": "list",
    "aria-haspopup": "listbox",
    "aria-label": label,
});

// ProseMirror only reads `attributes` when it is given them, so a new label is set again here.
$effect(() => {
    view?.setProps({ attributes });
});

// Props are read when the editor is made and from its callbacks, so a change doesn't remake it.
const mount: Attachment<HTMLElement> = (node) => {
    const mounted: EditorView = untrack(() =>
        new EditorView(node, {
            state: create(initial),
            attributes,
            handlePaste: (_view, event) => {
                // Office ranges carry text/plain beside an image; a browser's "Copy image" adds only text/html.
                if (event.clipboardData?.types.includes("text/plain")) return false;

                return takeFiles(event.clipboardData);
            },
            handleDrop: (_view, event) => {
                if (!takeFiles(event.dataTransfer)) return false;

                event.preventDefault();

                return true;
            },
            dispatchTransaction: (transaction) => {
                const next = mounted.state.apply(transaction);
                mounted.updateState(next);
                editorState = next;

                if (transaction.docChanged) onChange?.(serializeMarkdown(next.doc));
            },
            handleDOMEvents: {
                focus: () => void (focused = true),
                // Waits until focus has reached the format bubble, which `focused` would close. Removing
                // the editor also blurs it, where state can't be set.
                blur: () => void setTimeout(() => (focused = mounted.hasFocus())),
            },
        })
    );
    view = mounted;
    editorState = mounted.state;

    return () => {
        mounted.destroy();
        view = undefined;
    };
};
</script>

<div class="editor">
    {#if empty}
        <p class="editor__placeholder" aria-hidden="true">{placeholder}</p>
    {/if}
    <div class="editor__surface" {@attach mount}></div>
</div>

<style>
@layer components {
    .editor {
        position: relative;
        min-width: 0;
    }

    .editor__placeholder {
        position: absolute;
        inset: 0 0 auto;
        margin: 0;
        color: var(--muted);
        pointer-events: none;
    }

    .editor__surface :global(.ProseMirror) {
        min-height: var(--space-7);
        max-height: 50dvh;
        overflow-y: auto;
        overscroll-behavior: contain;
        outline: none;
        overflow-wrap: anywhere;
        white-space: pre-wrap;
    }

    .editor__surface :global(.ProseMirror.ProseMirror-focused .editor__hint) {
        position: relative;
    }

    /* Out of the flow, so the caret sits at the line's start. */
    .editor__surface :global(.ProseMirror.ProseMirror-focused .editor__hint)::before {
        content: attr(data-hint);
        position: absolute;
        inset-block-start: 0;
        inset-inline: 0;
        overflow: hidden;
        color: var(--muted);
        text-overflow: ellipsis;
        white-space: nowrap;
        pointer-events: none;
    }

    .editor__surface :global(.ProseMirror-selectednode) {
        outline: var(--focus-width) solid var(--focus-ring);
    }
}
</style>
