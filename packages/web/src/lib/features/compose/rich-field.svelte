<script lang="ts">
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import CommandList from "./command-list.svelte";
import type { ComposerState } from "./composer-state.svelte.ts";
import Editor from "./editor.svelte";
import { suggestionAt } from "./editor/suggest.ts";
import { emojiInsertion } from "./emoji-insertion.ts";
import FormatBubble from "./format-bubble.svelte";
import { type Insert, makeInserts } from "./inserts.ts";
import SuggestionList from "./suggestion-list.svelte";
import type { Emoji } from "../emoji/emoji-catalog.ts";

type Props = {
    composer: ComposerState;
    /** Whether the editor's view is made, so there is a field to focus. */
    ready?: boolean;
    /** Called when Escape is pressed in the editor with nothing of its own to close. */
    onEscape: () => void;
    /** Called to add or remove the poll. */
    onPoll: () => void;
    /** Called to open the file picker. */
    onMedia: () => void;
    /** Called with the files dropped or pasted into the editor. */
    onFiles: (files: File[]) => void;
};

let { composer, ready = $bindable(false), onEscape, onPoll, onMedia, onFiles }: Props = $props();

let view = $state.raw<EditorView>();
let editorState = $state.raw<EditorState>();
let focused = $state(false);
let editor = $state<ReturnType<typeof Editor>>();
let bubble = $state<ReturnType<typeof FormatBubble>>();
let list = $state<ReturnType<typeof SuggestionList>>();
let commandList = $state<ReturnType<typeof CommandList>>();

$effect(() => {
    ready = view !== undefined;
});

const inserts = $derived(
    makeInserts(() => view, {
        poll: composer.canStartPoll,
        media: composer.canAddMedia,
        onPoll,
        onMedia,
    }),
);

/** The inserts that are editor commands: the text blocks. */
export const blocks = (): readonly Insert[] =>
    inserts.filter((insert) => insert.command !== undefined);

export const focus = (): void => view?.focus();

export const hasFocus = (): boolean => view?.hasFocus() ?? false;

export const insertEmoji = (emoji: Emoji): boolean => {
    if (view === undefined) return false;

    const { $from: start, $to: end } = view.state.selection;
    // A selected block or the whole document has no line to put text in.
    if (!start.parent.inlineContent || !end.parent.inlineContent) return false;

    // A hard break stands as a character that doesn't touch the code.
    const text = emojiInsertion(
        start.parent.textBetween(0, start.parentOffset, undefined, "\uFFFC"),
        end.parent.textBetween(end.parentOffset, end.parent.content.size, undefined, "\uFFFC"),
        emoji.text,
        emoji.url !== undefined,
    );

    view.dispatch(view.state.tr.insertText(text).scrollIntoView());
    view.focus();

    return true;
};

export const setMarkdown = (markdown: string): void => editor?.setMarkdown(markdown);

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

<div class="rich-field" onkeydowncapture={closeOnEscape}>
    <Editor
        placeholder={composer.placeholder}
        bind:this={editor}
        bind:view
        bind:editorState
        bind:focused
        initial={composer.draft.text}
        onChange={(text) => composer.change({ text })}
        onSubmit={() => {
            composer.post();

            return true;
        }}
        onLink={() => bubble?.link()}
        {onFiles}
        onSuggestionKey={(event, match) =>
        (match.kind === "command" ? commandList : list)?.handleKey(event) ?? false}
    />
</div>
<FormatBubble bind:this={bubble} {view} {editorState} {focused} />
<SuggestionList
    bind:this={list}
    {view}
    {editorState}
    suggestions={composer.suggestions}
    onEmoji={composer.useEmoji}
/>
<CommandList bind:this={commandList} {view} {editorState} {inserts} />

<style>
@layer components {
    .rich-field {
        position: relative;
        min-width: 0;
    }
}
</style>
