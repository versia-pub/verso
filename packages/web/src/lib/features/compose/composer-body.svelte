<script lang="ts">
import TriangleAlert from "@lucide/svelte/icons/triangle-exclamation-point";
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { tick, untrack } from "svelte";
import type { Status } from "../../api/mod.ts";
import Avatar from "../../ui/avatar.svelte";
import { conceal, reveal } from "../../ui/motion.ts";
import CommandList from "./command-list.svelte";
import type { ComposerState } from "./composer-state.svelte.ts";
import Editor from "./editor.svelte";
import { suggestionAt } from "./editor/suggest.ts";
import { emojiInsertion } from "./emoji-insertion.ts";
import FormatBubble from "./format-bubble.svelte";
import InsertButton from "./insert-button.svelte";
import { makeInserts } from "./inserts.ts";
import MediaList from "./media-list.svelte";
import PollEditor from "./poll-editor.svelte";
import SpoilerField from "./spoiler-field.svelte";
import SuggestionList from "./suggestion-list.svelte";
import { replyExcerpt } from "./reply-excerpt.ts";
import type { EmojiSuggestion } from "./suggestions.ts";

type Props = {
    composer: ComposerState;
    /** The post this one replies to, if any. */
    replyTo?: Pick<Status, "account" | "content" | "spoiler_text" | "media_attachments">;
    /** Whether the content warning field shows. */
    spoilerShown: boolean;
    /** The rich editor's view, once it is made. */
    view?: EditorView;
    /** Whether there is a field to focus: the rich editor or, in Markdown mode, the textarea. */
    ready?: boolean;
    /** Called when Escape is pressed in the editor with nothing of its own to close. */
    onEscape: () => void;
    /** Called to add or remove the poll. */
    onPoll: () => void;
    /** Called to open the file picker. */
    onMedia: () => void;
};

let {
    composer,
    replyTo,
    spoilerShown,
    view = $bindable(),
    ready = $bindable(false),
    onEscape,
    onPoll,
    onMedia,
}: Props = $props();

let editorState = $state.raw<EditorState>();
let focused = $state(false);
let editor = $state<ReturnType<typeof Editor>>();
let list = $state<ReturnType<typeof SuggestionList>>();
let commandList = $state<ReturnType<typeof CommandList>>();
let spoilerField = $state<ReturnType<typeof SpoilerField>>();
let pollEditor = $state<ReturnType<typeof PollEditor>>();
let mediaList = $state<ReturnType<typeof MediaList>>();
let markdownField = $state<HTMLTextAreaElement>();
let dragging = $state(false);

const markdownMode = $derived(composer.draft.markdownMode);

$effect(() => {
    ready = view !== undefined || markdownField !== undefined;
});

/** Puts the cursor in the post's field. */
export const focus = (): void => {
    if (markdownMode) markdownField?.focus();
    else view?.focus();
};

// Swapping the fields removes the focused one, so focus follows to the new one.
let wasMarkdown = untrack(() => markdownMode);

$effect.pre(() => {
    if (markdownMode === wasMarkdown) return;

    wasMarkdown = markdownMode;
    const hadFocus = (view?.hasFocus() ?? false) || document.activeElement === markdownField;
    if (hadFocus) void tick().then(focus);
});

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

/** Inserts `emoji` at the cursor, in place of the selection, and records that it was used. */
export const insertEmoji = (emoji: EmojiSuggestion): void => {
    const custom = emoji.url !== undefined;

    if (markdownMode) {
        const field = markdownField;
        if (field === undefined) return;

        const { value, selectionStart, selectionEnd } = field;
        const text = emojiInsertion(
            value.slice(0, selectionStart),
            value.slice(selectionEnd),
            emoji.text,
            custom,
        );

        field.setRangeText(text, selectionStart, selectionEnd, "end");
        composer.change({ text: field.value });
        field.focus();
    } else {
        if (view === undefined) return;

        const { $from: start, $to: end } = view.state.selection;
        // A selected block or the whole document has no line to put text in.
        if (!start.parent.inlineContent || !end.parent.inlineContent) return;

        // A hard break stands as a character that doesn't touch the code.
        const text = emojiInsertion(
            start.parent.textBetween(0, start.parentOffset, undefined, "\uFFFC"),
            end.parent.textBetween(end.parentOffset, end.parent.content.size, undefined, "\uFFFC"),
            emoji.text,
            custom,
        );

        view.dispatch(view.state.tr.insertText(text).scrollIntoView());
        view.focus();
    }

    composer.useEmoji(emoji);
};

/** Replaces the editor's text and forgets its undo history. */
export const setMarkdown = (markdown: string): void => {
    // The textarea shows the draft's text as it is.
    if (!markdownMode) editor?.setMarkdown(markdown);
};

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

const onMarkdownKeyDown = (event: KeyboardEvent): void => {
    if (event.isComposing) return;

    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        void composer.post();
    } else if (event.key === "Escape") {
        event.preventDefault();
        onEscape();
    }
};

const onMarkdownPaste = (event: ClipboardEvent): void => {
    // As in the editor: a copied image can come with text beside it, and the text wins.
    if (event.clipboardData?.types.includes("text/plain")) return;

    const files = [...event.clipboardData?.files ?? []];
    if (files.length === 0) return;

    event.preventDefault();
    addFiles(files);
};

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
        {@const name = replyTo.account.display_name || replyTo.account.username}
        {@const excerpt = replyExcerpt(replyTo)}
        <div class="composer-body__reply composer-body__excerpt" in:reveal out:conceal>
            <Avatar {name} src={replyTo.account.avatar_static} size={20} />
            <p class="composer-body__excerpt-text">
                <span class="visually-hidden">Replying to </span><strong>{name}</strong><span
                    class="visually-hidden">:</span>
                {#if excerpt.warning !== undefined}
                    <TriangleAlert size={14} aria-hidden="true" class="composer-body__warning" /><span
                        class="visually-hidden">Content warning: </span>{excerpt.warning}
                {:else}
                    {excerpt.text}
                {/if}
            </p>
        </div>
    {:else if composer.draft.inReplyToId !== null}
        <p class="composer-body__reply" in:reveal out:conceal>
            Replying to a post that's no longer available
        </p>
    {/if}
    {#if spoilerShown}
        <div in:reveal out:conceal>
            <SpoilerField
                bind:this={spoilerField}
                value={composer.draft.spoiler}
                onChange={(spoiler) => composer.change({ spoiler })}
            />
        </div>
    {/if}
    {#if markdownMode}
        <textarea
            bind:this={markdownField}
            class="composer-body__markdown"
            aria-label="Write a post"
            spellcheck="true"
            readonly={composer.posting}
            value={composer.draft.text}
            oninput={(event) => composer.change({ text: event.currentTarget.value })}
            onkeydown={onMarkdownKeyDown}
            onpaste={onMarkdownPaste}
        ></textarea>
    {:else}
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
    <SuggestionList
        bind:this={list}
        {view}
        {editorState}
        suggestions={composer.suggestions}
        onEmoji={composer.useEmoji}
    />
    <CommandList bind:this={commandList} {view} {editorState} {inserts} />
    {/if}
    <MediaList bind:this={mediaList} {composer} onEmpty={() => view?.focus()} />
    <PollEditor bind:this={pollEditor} {composer} />
</div>

<style>
@layer components {
    .composer-body {
        --composer-body-min: 12rem;

        display: grid;
        flex: 1;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-3);
        align-content: start;
        min-height: calc(var(--composer-body-min) + var(--composer-grown));
        padding: var(--space-2) var(--space-5);
        overflow-x: hidden;
        overflow-y: auto;
        overscroll-behavior: contain;

        /* What the viewer dragged the editor taller by, on a wide screen. */
        --composer-grow: 0px;
        /* The growth stops short of the dialog's maximum height, leaving room for its header and footer. */
        --composer-grown: max(
            0px,
            min(var(--composer-grow), calc(100dvh - 2 * var(--composer-gap) - 2 * var(--composer-body-min)))
        );
        /* The wide inserter's size, which the gutter makes room for. */
        --composer-inserter: 28px;

        & :global(.ProseMirror) {
            max-height: none;
            min-height: calc(8rem + var(--composer-grown));
        }

        &:has(:global(.media-list__grid, .poll-editor)) :global(.ProseMirror) {
            min-height: calc(3rem + var(--composer-grown));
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

    .composer-body__markdown {
        box-sizing: border-box;
        inline-size: 100%;
        min-block-size: calc(8rem + var(--composer-grown));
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

        &:read-only {
            color: var(--muted);
        }
    }

    .composer-body__reply {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .composer-body__excerpt {
        display: flex;
        align-items: flex-start;
        gap: var(--space-2);
    }

    .composer-body__excerpt-text {
        display: -webkit-box;
        min-width: 0;
        margin: 0;
        overflow: hidden;
        line-clamp: 2;
        -webkit-line-clamp: 2;
        -webkit-box-orient: vertical;
        overflow-wrap: anywhere;

        & strong {
            color: var(--text);
            font-weight: 600;
        }

        & :global(.composer-body__warning) {
            display: inline;
            margin-inline-end: var(--space-1);
            vertical-align: -2px;
        }
    }

    @media (width >= 43.75em) {
        /* Room for the inserter, with a gap on both sides. */
        .composer-body {
            --composer-grow: var(--composer-editor-extra, 0px);

            padding-inline-start: calc(var(--space-2) + var(--composer-inserter) + var(--space-2));
        }
    }

    @media (width < 43.75em) {
        /* iOS zooms into a field under 16px when it takes focus. */
        .composer-body {
            padding-inline: var(--space-4);
            font-size: var(--text-base);
        }
    }
}
</style>
