<script lang="ts">
import type { ComposerState } from "./composer-state.svelte.ts";
import { emojiInsertion } from "./emoji-insertion.ts";
import type { Emoji } from "../emoji/emoji-catalog.ts";
import type { Insert } from "./inserts.ts";

type Props = {
    composer: ComposerState;
    /** Whether the textarea is there to focus. */
    ready?: boolean;
    /** Called when Escape is pressed in the field. */
    onEscape: () => void;
    /** Called with the files pasted into the field. */
    onFiles: (files: File[]) => void;
};

let { composer, ready = $bindable(false), onEscape, onFiles }: Props = $props();

let textarea = $state<HTMLTextAreaElement>();

$effect(() => {
    ready = textarea !== undefined;
});

export const focus = (): void => textarea?.focus();

export const hasFocus = (): boolean => document.activeElement === textarea;

export const insertEmoji = (emoji: Emoji): boolean => {
    if (textarea === undefined) return false;

    const { value, selectionStart, selectionEnd } = textarea;
    const text = emojiInsertion(
        value.slice(0, selectionStart),
        value.slice(selectionEnd),
        emoji.text,
        emoji.url !== undefined,
    );

    textarea.setRangeText(text, selectionStart, selectionEnd, "end");
    composer.change({ text: textarea.value });
    textarea.focus();

    return true;
};

/** The text blocks the field can turn a line into: none, since it takes plain text. */
export const blocks = (): readonly Insert[] => [];

// The textarea shows the draft's text as it is.
export const setMarkdown = (): void => {};

const onKeyDown = (event: KeyboardEvent): void => {
    if (event.isComposing) return;

    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        composer.post();
    } else if (event.key === "Escape") {
        event.preventDefault();
        onEscape();
    }
};

const onPaste = (event: ClipboardEvent): void => {
    // As in the editor: a copied image can come with text beside it, and the text wins.
    if (event.clipboardData?.types.includes("text/plain")) return;

    const files = [...event.clipboardData?.files ?? []];
    if (files.length === 0) return;

    event.preventDefault();
    onFiles(files);
};
</script>

<textarea
    bind:this={textarea}
    class="markdown-field"
    aria-label="Write a post"
    placeholder={composer.placeholder}
    spellcheck="true"
    value={composer.draft.text}
    oninput={(event) => composer.change({ text: event.currentTarget.value })}
    onkeydown={onKeyDown}
    onpaste={onPaste}
></textarea>

<style>
@layer components {
    .markdown-field {
        box-sizing: border-box;
        inline-size: 100%;
        flex: 1 0 auto;
        min-block-size: var(--space-7);
        padding: 0;
        border: 0;
        outline: none;
        background: transparent;
        color: var(--text);
        font: inherit;
        font-family: var(--font-mono);
        field-sizing: content;
        overflow-wrap: anywhere;
        resize: none;

        &::placeholder {
            color: var(--muted);
        }
    }
}
</style>
