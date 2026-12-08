<script lang="ts">
import ChartBar from "@lucide/svelte/icons/chart-bar";
import ImagePlus from "@lucide/svelte/icons/image-plus";
import SmilePlus from "@lucide/svelte/icons/smile-plus";
import TriangleAlert from "@lucide/svelte/icons/triangle-exclamation-point";
import type { ComposerState } from "./composer-state.svelte.ts";
import EmojiPicker from "./emoji-picker.svelte";
import type { EmojiSuggestion } from "./suggestions.ts";

type Props = {
    composer: ComposerState;
    /** The `anchor-name` the emoji picker opens beside. */
    anchor: string;
    /** Whether the content warning field shows. */
    spoilerShown: boolean;
    /** Called to show or hide the content warning field. */
    onSpoiler: () => void;
    /** Called to add or remove the poll. */
    onPoll: () => void;
    /** Called with an emoji picked, to put in the post. */
    onEmoji: (emoji: EmojiSuggestion) => void;
};

let { composer, anchor, spoilerShown, onSpoiler, onPoll, onEmoji }: Props = $props();

const id = $props.id();
const pickerId = `${id}-emoji`;

const { limits } = $derived(composer);
const draft = $derived(composer.draft);
const mediaOff = $derived(
    draft.poll !== null || draft.media.length + composer.pending.length >= limits.mediaAttachments,
);
const pollOff = $derived(draft.media.length > 0 || composer.pending.length > 0);

let input = $state<HTMLInputElement>();
let picker = $state<ReturnType<typeof EmojiPicker>>();
let emojiOpen = $state(false);

const emojiOff = $derived(composer.emoji.catalog === undefined || composer.posting);

/** Opens the emoji picker, unless it can't be used now. */
export const openEmoji = (): void => {
    if (!emojiOff) picker?.show();
};

/** Opens the file picker, unless media can't be added now. */
export const pickMedia = (): void => {
    if (!mediaOff) input?.click();
};
</script>

<div class="composer-tools">
    <input
        bind:this={input}
        hidden
        type="file"
        multiple
        accept={limits.supportedMimeTypes?.join(",")}
        onchange={(event) => {
            void composer.addFiles([...event.currentTarget.files ?? []]);
            event.currentTarget.value = "";
        }}
    />
    <button
        type="button"
        class="composer-tools__button"
        aria-label="Add media"
        aria-disabled={mediaOff}
        onclick={pickMedia}
    >
        <ImagePlus size={20} aria-hidden="true" />
    </button>
    <button
        type="button"
        class="composer-tools__button"
        aria-label="Poll"
        aria-pressed={draft.poll !== null}
        aria-disabled={pollOff}
        onclick={() => {
            if (draft.poll !== null || !pollOff) onPoll();
        }}
    >
        <ChartBar size={20} aria-hidden="true" />
    </button>
    <button
        type="button"
        class="composer-tools__button"
        aria-label="Content warning"
        aria-pressed={spoilerShown}
        onclick={onSpoiler}
    >
        <TriangleAlert size={20} aria-hidden="true" />
    </button>
    <button
        type="button"
        class="composer-tools__button composer-tools__emoji"
        aria-label="Emoji"
        aria-haspopup="dialog"
        aria-expanded={emojiOpen}
        aria-disabled={emojiOff}
        popovertarget={emojiOff ? undefined : pickerId}
        style:anchor-name={anchor}
    >
        <SmilePlus size={20} aria-hidden="true" />
    </button>
    <EmojiPicker bind:this={picker} {composer} id={pickerId} {anchor} bind:open={emojiOpen}
        onPick={onEmoji} />
</div>

<style>
@layer components {
    .composer-tools {
        display: flex;
        flex: none;
        /* Keeps two pressed buttons side by side from merging into one shape. */
        gap: var(--space-1);
    }

    .composer-tools__button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: var(--size-target);
        height: var(--size-target);
        padding: 0;
        border: 1px solid transparent;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--muted);
        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:not([aria-disabled="true"]):active {
            scale: var(--scale-press);
        }

        &[aria-pressed="true"],
        &[aria-expanded="true"] {
            background: var(--accent-soft);
            color: var(--text);

            /* Forced colors drop the background, so the border shows the state there. */
            @media (forced-colors: active) {
                border-color: Highlight;
            }
        }

        &[aria-disabled="true"] {
            opacity: var(--opacity-disabled);
            cursor: default;
        }
    }

    @media (width < 43.75em) {
        .composer-tools {
            gap: 0;
        }
    }

    /* Below this width the More menu has an Emoji item and the footer keeps its room. */
    @media (width < 22.5em) {
        .composer-tools__emoji {
            display: none;
        }
    }

    @media (hover: hover) {
        .composer-tools__button:not([aria-disabled="true"], [aria-pressed="true"], [aria-expanded="true"]):hover {
            background: var(--soft);
            color: var(--text);
        }
    }
}
</style>
