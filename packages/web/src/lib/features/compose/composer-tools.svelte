<script lang="ts">
import ChartBar from "@lucide/svelte/icons/chart-bar";
import ImagePlus from "@lucide/svelte/icons/image-plus";
import TriangleAlert from "@lucide/svelte/icons/triangle-exclamation-point";
import type { ComposerState } from "./composer-state.svelte.ts";

type Props = {
    composer: ComposerState;
    /** Whether the content warning field shows. */
    spoilerShown: boolean;
    /** Called to show or hide the content warning field. */
    onSpoiler: () => void;
    /** Called to add or remove the poll. */
    onPoll: () => void;
};

let { composer, spoilerShown, onSpoiler, onPoll }: Props = $props();

const { limits } = $derived(composer);
const draft = $derived(composer.draft);
const mediaOff = $derived(
    draft.poll !== null || draft.media.length + composer.pending.length >= limits.mediaAttachments,
);
const pollOff = $derived(draft.media.length > 0 || composer.pending.length > 0);

let input = $state<HTMLInputElement>();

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

        &[aria-pressed="true"] {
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

    @media (hover: hover) {
        .composer-tools__button:not([aria-disabled="true"], [aria-pressed="true"]):hover {
            background: var(--soft);
            color: var(--text);
        }
    }
}
</style>
