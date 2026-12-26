<script lang="ts">
import { tick, untrack } from "svelte";
import type { Status } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import { conceal, reveal } from "../../ui/motion.ts";
import StatusCompact from "../../ui/status/status-compact.svelte";
import { quoteNotice } from "../../ui/status/thread.ts";
import { domainOf } from "../status/app-status.ts";
import BodyResizer from "./body-resizer.svelte";
import ComposerQuote from "./composer-quote.svelte";
import type { ComposerState } from "./composer-state.svelte.ts";
import FixedPoll from "./fixed-poll.svelte";
import MarkdownField from "./markdown-field.svelte";
import MediaList from "./media-list.svelte";
import PollEditor from "./poll-editor.svelte";
import PostReference from "./post-reference.svelte";
import SpoilerField from "./spoiler-field.svelte";
import type { PostField } from "./post-field.ts";
import RichField from "./rich-field.svelte";
import type { Emoji } from "../emoji/emoji-catalog.ts";
import type { Insert } from "./inserts.ts";

type Props = {
    composer: ComposerState;
    /** The post this one replies to, if any. */
    replyTo?: Status;
    /** The post this one quotes, if it can be shown. */
    quoteOf?: Status;
    /** Whether the content warning field shows. */
    spoilerShown: boolean;
    /** Whether the viewer can drag the body taller, on a wide screen. */
    resizable: boolean;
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
    quoteOf,
    spoilerShown,
    resizable,
    ready = $bindable(false),
    onEscape,
    onPoll,
    onMedia,
}: Props = $props();

const app = useApp();
const id = $props.id();
const editedQuote = $derived(composer.edit?.status.quote ?? null);
let element = $state<HTMLDivElement>();
let text = $state<HTMLDivElement>();
let spoilerField = $state<ReturnType<typeof SpoilerField>>();
let pollEditor = $state<ReturnType<typeof PollEditor>>();
let mediaList = $state<ReturnType<typeof MediaList>>();
let field = $state<PostField>();
let dragging = $state(false);

const markdownMode = $derived(composer.draft.markdownMode);

/** Puts the cursor in the post's field. */
export const focus = (): void => field?.focus();

// Swapping the fields removes the focused one, so focus follows to the new one.
let wasMarkdown = untrack(() => markdownMode);

$effect.pre(() => {
    if (markdownMode === wasMarkdown) return;

    wasMarkdown = markdownMode;
    const hadFocus = field?.hasFocus() ?? false;
    if (hadFocus) void tick().then(focus);
});

/** Whether the post's field has focus. */
export const hasFocus = (): boolean => field?.hasFocus() ?? false;

/** The text blocks the post's field can turn a line into, none in Markdown mode. */
export const blocks = (): readonly Insert[] => field?.blocks() ?? [];

/** Inserts `emoji` at the cursor, in place of the selection, and records that it was used. */
export const insertEmoji = (emoji: Emoji): void => {
    if (field?.insertEmoji(emoji)) composer.useEmoji(emoji);
};

/** Replaces the editor's text and forgets its undo history. */
export const setMarkdown = (markdown: string): void => field?.setMarkdown(markdown);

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
</script>

<!-- svelte-ignore a11y_no_static_element_interactions: A drop target, and "Add media" is the keyboard path. -->
<div
    {id}
    bind:this={element}
    class="composer-body"
    class:composer-body--dragging={dragging}
    inert={composer.saving}
    ondragover={ (event) => {
        if (!hasFiles(event)) return;

        event.preventDefault();
        // A poll can't take media, so there is nothing to drop on.
        dragging = !composer.hasPoll;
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
        <div class="composer-body__reply" in:reveal out:conceal>
            <PostReference opening="Replying to" status={replyTo}>
                <StatusCompact status={replyTo} domain={domainOf(app)} lines={2} textOnly />
            </PostReference>
        </div>
    {:else if composer.draft.inReplyToId !== null}
        <p class="composer-body__reply composer-body__reply--gone" in:reveal out:conceal>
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
    <div bind:this={text} class="composer-body__text">
        {#if markdownMode}
            <MarkdownField
                bind:this={field}
                bind:ready
                {composer}
                {onEscape}
                onFiles={addFiles}
            />
        {:else}
            <RichField
                bind:this={field}
                bind:ready
                {composer}
                {onEscape}
                {onPoll}
                {onMedia}
                onFiles={addFiles}
            />
        {/if}
    </div>
    <MediaList bind:this={mediaList} {composer} onEmpty={() => field?.focus()} />
    <PollEditor bind:this={pollEditor} {composer} />
    {#if composer.edit?.status.poll}
        <FixedPoll poll={composer.edit.status.poll} />
    {/if}
    {#if composer.draft.quotedStatusId !== null || editedQuote !== null}
        <div in:reveal out:conceal>
            <ComposerQuote
                {quoteOf}
                notice={quoteNotice(editedQuote) ?? "Quoting a post that's no longer available"}
            />
        </div>
    {/if}
</div>
{#if resizable && element !== undefined && text !== undefined}
    <BodyResizer body={element} {text} />
{/if}

<style>
@layer components {
    .composer-body {
        --composer-body-min: 12rem;

        /* Holds visually hidden children, like the poll's legend, so they don't overflow the dialog. */
        position: relative;
        display: flex;
        flex: 1;
        flex-direction: column;
        gap: var(--space-3);
        min-height: var(--composer-body-min);
        padding: var(--space-2) var(--composer-inset);
        overflow-x: hidden;
        overflow-y: auto;
        overscroll-behavior: contain;

        /* The editor takes the height the other parts leave, so a click anywhere in it lands in the text. */
        & :global(:is(.rich-field, .editor, .editor__surface)) {
            display: flex;
            flex: 1 0 auto;
            flex-direction: column;
        }

        & :global(.ProseMirror) {
            flex: 1 0 auto;
            max-height: none;
            min-height: var(--space-7);
        }

        &.composer-body--dragging {
            outline: var(--line-strong) dashed var(--focus-ring);
            outline-offset: calc(-1 * var(--focus-offset));
            background: var(--accent-soft);
        }
    }

    /*
     * As tall as in an empty composer, or as the resizer's `--composer-height` makes it, whatever
     * joins it in the body. It gives way before the body scrolls.
     */
    .composer-body__text {
        display: flex;
        flex: 1 1
            calc(var(--composer-height, var(--composer-body-min)) - 2 * var(--space-2));
        flex-direction: column;

        /* A height the viewer chose holds a longer text, which scrolls above the media. */
        &:global([data-resized]) {
            position: relative;
            min-height: var(--space-7);
            /* The scrollbar sits at the dialog's edge. */
            margin-inline: calc(-1 * var(--composer-inset));
            padding-inline: var(--composer-inset);
            overflow: hidden auto;
            overscroll-behavior: contain;
        }
    }

    .composer-body__reply {
        margin: 0;
        font-size: var(--text-sm);
    }

    .composer-body__reply--gone {
        color: var(--muted);
    }

    @media (width >= 43.75em) {
        .composer-body {
            /* A zero basis would ignore the height the text asks for. */
            flex: 1 1 auto;
        }
    }

    @media (width < 43.75em) {
        .composer-body {
            /* iOS zooms into a field under 16px when it takes focus. */
            font-size: var(--text-md);
        }
    }
}
    </style>
