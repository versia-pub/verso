<script lang="ts">
import TriangleAlert from "@lucide/svelte/icons/triangle-exclamation-point";
import { tick, untrack } from "svelte";
import { z } from "zod";
import type { Status } from "../../api/mod.ts";
import { deviceStore, stored } from "../../session/stored.ts";
import Avatar from "../../ui/avatar.svelte";
import { conceal, reveal } from "../../ui/motion.ts";
import { nameOf } from "../../ui/status/name.ts";
import type { ComposerState } from "./composer-state.svelte.ts";
import MarkdownField from "./markdown-field.svelte";
import MediaList from "./media-list.svelte";
import PollEditor from "./poll-editor.svelte";
import SpoilerField from "./spoiler-field.svelte";
import type { PostField } from "./post-field.ts";
import RichField from "./rich-field.svelte";
import { replyExcerpt } from "./reply-excerpt.ts";
import type { Emoji } from "./emoji-catalog.ts";
import type { Insert } from "./inserts.ts";

type Props = {
    composer: ComposerState;
    /** The post this one replies to, if any. */
    replyTo?: Pick<Status, "account" | "content" | "spoiler_text" | "media_attachments">;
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
    spoilerShown,
    resizable,
    ready = $bindable(false),
    onEscape,
    onPoll,
    onMedia,
}: Props = $props();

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

const savedHeight = stored(deviceStore(), "verso.composer-height", z.number().positive(), 0);

// Blocked or full storage only loses the memory.
const readHeight = (): number => {
    try {
        return savedHeight.get();
    } catch {
        return 0;
    }
};

const writeHeight = (height: number): void => {
    try {
        savedHeight.set(height);
    } catch {
        // See readHeight.
    }
};

/** Restores the height the viewer dragged the body to and saves each new one. */
const rememberHeight = (node: HTMLElement): () => void => {
    const height = readHeight();
    if (height > 0) node.style.height = `${height}px`;

    // Only the native resizer and the restore above set an inline height, content growth doesn't.
    const observer = new ResizeObserver(() => {
        if (node.style.height !== "") writeHeight(Math.round(Number.parseFloat(node.style.height)));
    });
    observer.observe(node);

    return () => {
        observer.disconnect();
        node.style.removeProperty("height");
    };
};
</script>

<!-- svelte-ignore a11y_no_static_element_interactions: A drop target, and "Add media" is the keyboard path. -->
<div
    class="composer-body"
    class:composer-body--dragging={dragging}
    {@attach resizable ? rememberHeight : undefined}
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
        {@const name = nameOf(replyTo.account)}
        {@const excerpt = replyExcerpt(replyTo)}
        <div class="composer-body__reply composer-body__excerpt" in:reveal out:conceal>
            <Avatar {name} src={replyTo.account.avatar_static} size={20} />
            <p class="composer-body__excerpt-text">
                <span class="visually-hidden">Replying to </span><strong>{name}</strong><span
                    class="visually-hidden">:</span>
                {#if excerpt.warning !== undefined}
                    <TriangleAlert size={16} aria-hidden="true" class="composer-body__warning" /><span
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
    <MediaList bind:this={mediaList} {composer} onEmpty={() => field?.focus()} />
    <PollEditor bind:this={pollEditor} {composer} />
</div>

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
        padding: var(--space-2) var(--space-5);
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
            min-height: 8rem;
        }

        &:has(:global(.media-list__grid, .poll-editor)) :global(.ProseMirror) {
            min-height: 3rem;
        }

        &.composer-body--dragging {
            outline: 2px dashed var(--focus-ring);
            outline-offset: -2px;
            background: var(--accent-soft);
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
        .composer-body {
            /* A zero basis would ignore the height the resizer sets. */
            flex: 1 1 auto;
            resize: vertical;
        }
    }

    @media (width < 43.75em) {
        .composer-body {
            padding-inline: var(--space-4);
            /* iOS zooms into a field under 16px when it takes focus. */
            font-size: var(--text-base);
        }
    }
}
</style>
