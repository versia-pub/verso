<script lang="ts">
import { EditorState, Selection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { untrack } from "svelte";
import type { Attachment } from "svelte/attachments";
import { parseMarkdown, serializeMarkdown } from "./editor/markdown.ts";
import { composerPlugins } from "./editor/plugins.ts";
import { schema } from "./editor/schema.ts";
import type { SuggestionKeyEvent, SuggestionMatch } from "./editor/suggest.ts";
import { pickSplash } from "./splash.ts";

type Props = {
    /** The Markdown the editor starts with. Later changes to it are ignored; use `setMarkdown`. */
    initial?: string;
    /** The editor's accessible name. */
    label?: string;
    /** Stops edits, for while the text is being sent. The editor keeps its focus. */
    locked?: boolean;
    /** Called with the Markdown after each change the viewer makes. */
    onChange?: (markdown: string) => void;
    /** Called on Mod-Enter. Returns whether it took the key. */
    onSubmit?: () => boolean;
    /** Called with the files pasted or dropped on the editor, which then don't insert anything. */
    onFiles?: (files: File[]) => void;
    /** Called on the keys pressed while a suggestion shows. Returns whether it took the key. */
    onSuggestionKey?: (event: SuggestionKeyEvent, match: SuggestionMatch) => boolean;
    /** Whether a `/` on a line of its own offers block commands, and an empty line hints at them. */
    commands?: boolean;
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
    locked = false,
    onChange,
    onSubmit,
    onFiles,
    onSuggestionKey,
    commands = false,
    view = $bindable(),
    editorState = $bindable(),
    focused = $bindable(false),
}: Props = $props();

const splash = pickSplash();

// Read once with the other props that make the editor, so a change doesn't remake it.
const plugins = composerPlugins({
    commands: untrack(() => commands),
    onSubmit: () => onSubmit?.() ?? false,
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

// ProseMirror only reads `attributes` when it is given them, so a new label is set again here.
$effect(() => {
    view?.setProps({
        attributes: {
            role: "textbox",
            "aria-multiline": "true",
            "aria-autocomplete": "list",
            "aria-haspopup": "listbox",
            "aria-label": label,
        },
    });
});

// Props are read when the editor is made and from its callbacks, so a change doesn't remake it.
const mount: Attachment<HTMLElement> = (node) => {
    const mounted: EditorView = untrack(() =>
        new EditorView(node, {
            state: create(initial),
            attributes: {
                role: "textbox",
                "aria-multiline": "true",
                "aria-autocomplete": "list",
                "aria-haspopup": "listbox",
                "aria-label": label,
            },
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
                if (locked && transaction.docChanged) return;

                const next = mounted.state.apply(transaction);
                mounted.updateState(next);
                editorState = next;

                if (transaction.docChanged) onChange?.(serializeMarkdown(next.doc));
            },
            handleDOMEvents: {
                beforeinput: (_view, event) => {
                    if (!locked) return false;

                    event.preventDefault();

                    return true;
                },
                focus: () => void (focused = true),
                // Removing a focused editor blurs it where state can't be set, so this waits.
                blur: () => queueMicrotask(() => (focused = false)),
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

<div class="editor" class:editor--locked={locked}>
    {#if empty}
        <p class="editor__placeholder" aria-hidden="true">{splash}</p>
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
        min-height: 3rem;
        max-height: 50dvh;
        overflow-y: auto;
        overscroll-behavior: contain;
        outline: none;
        overflow-wrap: anywhere;
        white-space: pre-wrap;
        font-variant-ligatures: none;
    }

    .editor__surface :global(.ProseMirror.ProseMirror-focused .editor__hint) {
        position: relative;
    }

    /* Out of the flow, so the caret sits at the line's start; the end is left to the inserter's button. */
    .editor__surface :global(.ProseMirror.ProseMirror-focused .editor__hint)::before {
        content: attr(data-hint);
        position: absolute;
        inset-block-start: 0;
        inset-inline: 0 var(--space-6);
        overflow: hidden;
        color: var(--muted);
        text-overflow: ellipsis;
        white-space: nowrap;
        pointer-events: none;
    }

    /* The inserter's button sits at the line's end on phones, so the text stops short of it. */
    @media (width < 43.75em) {
        .editor__placeholder {
            padding-inline-end: var(--size-target);
        }

        .editor__surface :global(.ProseMirror.ProseMirror-focused .editor__hint)::before {
            inset-inline-end: var(--size-target);
        }
    }

    .editor--locked .editor__surface :global(.ProseMirror) {
        color: var(--muted);
    }

    .editor__surface :global(.ProseMirror > *) {
        margin: 0;
    }

    .editor__surface :global(.ProseMirror > * + *) {
        margin-block-start: var(--space-2);
    }

    .editor__surface :global(h1),
    .editor__surface :global(h2),
    .editor__surface :global(h3),
    .editor__surface :global(h4),
    .editor__surface :global(h5),
    .editor__surface :global(h6) {
        font-family: var(--font-display);
        font-size: var(--text-xl);
        line-height: var(--leading-tight);
        letter-spacing: var(--tracking-heading);
    }

    .editor__surface :global(blockquote) {
        padding-inline-start: var(--space-3);
        border-inline-start: 3px solid var(--accent);
        color: var(--muted);
    }

    .editor__surface :global(code) {
        padding: 0.1em 0.3em;
        border-radius: var(--radius-xs);
        background: var(--soft);
        font-size: 0.9em;
    }

    .editor__surface :global(pre) {
        padding: var(--space-3);
        overflow-x: auto;
        border-radius: var(--radius-sm);
        background: var(--soft);
    }

    .editor__surface :global(pre code) {
        padding: 0;
        background: none;
    }

    .editor__surface :global(ul),
    .editor__surface :global(ol) {
        padding-inline-start: var(--space-5);
    }

    .editor__surface :global(li) {
        position: relative;
    }

    .editor__surface :global(hr) {
        border: 0;
        border-block-start: 1px solid var(--border);
    }

    .editor__surface :global(.ProseMirror-selectednode) {
        outline: 2px solid var(--focus-ring);
    }
}
</style>
