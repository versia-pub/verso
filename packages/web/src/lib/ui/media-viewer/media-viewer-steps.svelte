<script lang="ts">
import ChevronLeft from "@lucide/svelte/icons/chevron-left";
import ChevronRight from "@lucide/svelte/icons/chevron-right";
import MediaViewerButton from "./media-viewer-button.svelte";

type Props = {
    current: number;
    count: number;
    onStep: (to: number) => void;
};

let { current, count, onStep }: Props = $props();
</script>

<div class="media-viewer__step media-viewer__step--previous">
    <MediaViewerButton
        label="Previous"
        disabled={current === 0}
        onclick={() => current > 0 && onStep(current - 1)}
    >
        <ChevronLeft size={24} aria-hidden="true" />
    </MediaViewerButton>
</div>
<div class="media-viewer__step media-viewer__step--next">
    <MediaViewerButton
        label="Next"
        disabled={current === count - 1}
        onclick={() => current < count - 1 && onStep(current + 1)}
    >
        <ChevronRight size={24} aria-hidden="true" />
    </MediaViewerButton>
</div>

<style>
@layer components {
    .media-viewer__step {
        display: none;
        position: absolute;
        inset-block-start: 50%;
        translate: 0 -50%;
        z-index: 1;

        @media (hover: hover) and (pointer: fine) {
            display: block;
        }

        &:dir(rtl) :global(svg) {
            scale: -1 1;
        }
    }

    .media-viewer__step--previous {
        inset-inline-start: var(--viewer-inset);
    }

    .media-viewer__step--next {
        inset-inline-end: var(--viewer-inset);
    }
}
</style>
