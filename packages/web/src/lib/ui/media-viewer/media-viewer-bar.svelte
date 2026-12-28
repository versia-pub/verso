<script lang="ts">
import ExternalLink from "@lucide/svelte/icons/external-link";
import X from "@lucide/svelte/icons/x";
import ZoomIn from "@lucide/svelte/icons/zoom-in";
import ZoomOut from "@lucide/svelte/icons/zoom-out";
import MediaViewerButton from "./media-viewer-button.svelte";

type Props = {
    /** Whether the viewer has its slides, which is when the buttons are there. */
    shown: boolean;
    /** Where the viewer is, like "2 of 3", or empty. */
    position: string;
    /** The file of the current picture. */
    original: string | undefined;
    /** Whether the picture can zoom in or out any further. */
    canZoomIn: boolean;
    canZoomOut: boolean;
    onClose: () => void;
    onZoom: (direction: 1 | -1) => void;
    closeButton?: HTMLButtonElement | null;
};

let {
    shown,
    position,
    original,
    canZoomIn,
    canZoomOut,
    onClose,
    onZoom,
    closeButton = $bindable(null),
}: Props = $props();
</script>

<header class="media-viewer__bar">
    <div class="media-viewer__group media-viewer__group--start">
        {#if shown}
            <MediaViewerButton bind:button={closeButton} label="Close" onclick={onClose}>
                <X size={20} aria-hidden="true" />
            </MediaViewerButton>
        {/if}
    </div>
    <p class="media-viewer__counter" aria-live="polite">{shown ? position : ""}</p>
    <div class="media-viewer__group media-viewer__group--end">
        {#if shown}
            <MediaViewerButton label="Zoom out" disabled={!canZoomOut} onclick={() => onZoom(-1)}>
                <ZoomOut size={20} aria-hidden="true" />
            </MediaViewerButton>
            <MediaViewerButton label="Zoom in" disabled={!canZoomIn} onclick={() => onZoom(1)}>
                <ZoomIn size={20} aria-hidden="true" />
            </MediaViewerButton>
            {#if original !== undefined}
                <MediaViewerButton label="Open original in a new tab" href={original}>
                    <ExternalLink size={20} aria-hidden="true" />
                </MediaViewerButton>
            {/if}
        {/if}
    </div>
</header>

<style>
@layer components {
    .media-viewer__bar {
        display: grid;
        /* The counter is centred until the buttons need more room than half the bar. */
        grid-template-columns: 1fr auto 1fr;
        align-items: center;
        gap: calc(var(--size-touch) - var(--size-control));
        padding: var(--space-2);
        padding-block-start: max(var(--space-2), env(safe-area-inset-top));
        padding-inline: max(var(--viewer-inset), env(safe-area-inset-left),
            env(safe-area-inset-right));
    }

    .media-viewer__group {
        display: flex;
        align-items: center;
        /* Room for the areas a finger presses, at any text size. */
        gap: calc(var(--size-touch) - var(--size-control));
    }

    .media-viewer__group--end {
        justify-content: flex-end;
    }

    .media-viewer__counter {
        margin: 0;
        text-align: center;
    }
}
</style>
