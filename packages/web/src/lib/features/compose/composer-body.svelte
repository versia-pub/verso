<script lang="ts">
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { tick } from "svelte";
import CommandList from "./command-list.svelte";
import type { ComposerState } from "./composer-state.svelte.ts";
import Editor from "./editor.svelte";
import { suggestionAt } from "./editor/suggest.ts";
import FormatBubble from "./format-bubble.svelte";
import InsertButton from "./insert-button.svelte";
import { makeInserts } from "./inserts.ts";
import MediaList from "./media-list.svelte";
import PollEditor from "./poll-editor.svelte";
import SpoilerField from "./spoiler-field.svelte";
import SuggestionList from "./suggestion-list.svelte";

type Props = {
    composer: ComposerState;
    /** The post this one replies to, if any. */
    replyTo?: { account: { acct: string } };
    /** Whether the content warning field shows. */
    spoilerShown: boolean;
    /** The editor's view, once it is made. */
    view?: EditorView;
    /** Called when Escape is pressed in the editor with nothing of its own to close. */
    onEscape: () => void;
    /** Called to add or remove the poll. */
    onPoll: () => void;
    /** Called to open the file picker. */
    onMedia: () => void;
};

let { composer, replyTo, spoilerShown, view = $bindable(), onEscape, onPoll, onMedia }: Props =
    $props();

let editorState = $state.raw<EditorState>();
let focused = $state(false);
let editor = $state<ReturnType<typeof Editor>>();
let list = $state<ReturnType<typeof SuggestionList>>();
let commandList = $state<ReturnType<typeof CommandList>>();
let spoilerField = $state<ReturnType<typeof SpoilerField>>();
let pollEditor = $state<ReturnType<typeof PollEditor>>();
let mediaList = $state<ReturnType<typeof MediaList>>();
let dragging = $state(false);

// The same rules as the tools' buttons.
const inserts = $derived(
    composer.posting ? [] : makeInserts(() => view, {
        poll: composer.draft.poll === null && composer.draft.media.length === 0 &&
            composer.pending.length === 0,
        media: composer.draft.poll === null &&
            composer.draft.media.length + composer.pending.length <
                composer.limits.mediaAttachments,
        onPoll,
        onMedia,
    }),
);

/** Replaces the editor's text and forgets its undo history. */
export const setMarkdown = (markdown: string): void => editor?.setMarkdown(markdown);

/** Puts the cursor in the content warning field, once it is there. */
export const focusSpoiler = async (): Promise<void> => {
    await tick();
    spoilerField?.focus();
};

/** Puts the cursor in the poll option at `index`. */
export const focusPollOption = (index: number): Promise<void> | undefined =>
    pollEditor?.focusOption(index);

/** Opens the panel of the first media without a description, with the cursor in its field. */
export const describeFirst = (): void => mediaList?.describeFirst();

const hasFiles = (event: DragEvent): boolean =>
    event.dataTransfer?.types.includes("Files") ?? false;

const addFiles = (files: File[]): void => void composer.addFiles(files);

// ProseMirror takes every Escape, so the dialog never gets its own close request from the editor.
const closeOnEscape = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || event.isComposing || !view?.dom.contains(event.target as Node)) {
        return;
    }
    // The suggestion list takes the first Escape.
    if (editorState !== undefined && suggestionAt(editorState) !== undefined) return;

    onEscape();
};
</script>

<!-- svelte-ignore a11y_no_static_element_interactions: A drop target, and "Add media" is the keyboard path. -->
<div
    class="composer-body"
    class:composer-body--dragging={dragging}
    onkeydowncapture={closeOnEscape}
    ondragover={ (event) => {
        if (!hasFiles(event)) return;

        event.preventDefault();
        // A poll can't take media, so there is nothing to drop on.
        dragging = composer.draft.poll === null;
    }}
    ondragleave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) dragging = false;
    }}
    ondrop={(event) => {
        dragging = false;
        // The editor takes files dropped on it.
        if (!hasFiles(event) || event.defaultPrevented) return;

        event.preventDefault();
        addFiles([...event.dataTransfer?.files ?? []]);
    }}
>
    {#if replyTo !== undefined}
        <p class="composer-body__reply">Replying to @{replyTo.account.acct}</p>
    {/if}
    {#if spoilerShown}
        <SpoilerField
            bind:this={spoilerField}
            value={composer.draft.spoiler}
            onChange={(spoiler) => composer.change({ spoiler })}
        />
    {/if}
    <div class="composer-body__editor">
        <Editor
            bind:this={editor}
            bind:view
            bind:editorState
            bind:focused
            commands
            initial={composer.draft.text}
            locked={composer.posting}
            onChange={(text) => composer.change({ text })}
            onSubmit={() => {
                void composer.post();

                return true;
            }}
            onFiles={addFiles}
            onSuggestionKey={(event, match) =>
            (match.kind === "command" ? commandList : list)?.handleKey(event) ?? false}
        />
        <InsertButton {view} {editorState} {inserts} />
    </div>
    <FormatBubble {view} {editorState} {focused} />
    <SuggestionList bind:this={list} {view} {editorState} suggestions={composer.suggestions} />
    <CommandList bind:this={commandList} {view} {editorState} {inserts} />
    <MediaList bind:this={mediaList} {composer} onEmpty={() => view?.focus()} />
    <PollEditor bind:this={pollEditor} {composer} />
</div>

<style>
@layer components {
    .composer-body {
        display: grid;
        flex: 1;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-3);
        align-content: start;
        min-height: 12rem;
        padding: var(--space-2) var(--space-5);
        overflow-x: hidden;
        overflow-y: auto;
        overscroll-behavior: contain;

        & :global(.ProseMirror) {
            max-height: none;
            min-height: 8rem;
        }

        &.composer-body--dragging {
            outline: 2px dashed var(--focus-ring);
            outline-offset: -2px;
            background: var(--accent-soft);
        }
    }

    .composer-body__editor {
        position: relative;
        min-width: 0;
    }

    .composer-body__reply {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-meta);
    }

    @media (width < 43.75em) {
        .composer-body {
            padding-inline: var(--space-4);
        }
    }
}
</style>
