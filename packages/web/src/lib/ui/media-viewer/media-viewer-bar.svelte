<script lang="ts">
import ExternalLink from "@lucide/svelte/icons/external-link";
import X from "@lucide/svelte/icons/x";
import MediaViewerButton from "./media-viewer-button.svelte";

type Props = {
    /** Whether the viewer has its slides, which is when the buttons are there. */
    shown: boolean;
    /** Where the viewer is, like "2 of 3", or empty. */
    position: string;
    /** The file of the current picture. */
    original: string | undefined;
    onClose: () => void;
    closeButton?: HTMLButtonElement | null;
};

let { shown, position, original, onClose, closeButton = $bindable(null) }: Props = $props();
</script>

<header class="media-viewer__bar">
    {#if shown}
        <MediaViewerButton bind:button={closeButton} label="Close" onclick={onClose}>
            <X size={22} aria-hidden="true" />
        </MediaViewerButton>
    {/if}
    <p class="media-viewer__counter" aria-live="polite">{shown ? position : ""}</p>
    {#if shown && original !== undefined}
        <MediaViewerButton label="Open original in a new tab" href={original}>
            <ExternalLink size={20} aria-hidden="true" />
        </MediaViewerButton>
    {/if}
</header>

<style>
@layer components {
    .media-viewer__bar {
        display: grid;
        grid-template-columns: var(--size-target) 1fr var(--size-target);
        align-items: center;
        gap: var(--space-2);
        padding: var(--space-2);
        padding-block-start: max(var(--space-2), env(safe-area-inset-top));
        padding-inline: max(var(--space-2), env(safe-area-inset-left), env(safe-area-inset-right));
    }

    .media-viewer__counter {
        grid-column: 2;
        margin: 0;
        font-size: var(--text-sm);
        font-variant-numeric: tabular-nums;
        text-align: center;
    }
}
</style>
