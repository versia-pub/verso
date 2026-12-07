<script lang="ts">
import MediaIcon from "./media-icon.svelte";
import { showsPreview } from "./media-labels.ts";

type Props = {
    /** The media's type, like "video". */
    type: string;
    /** The picture to show, if the media has one that is worth showing. */
    previewUrl: string | null;
};

let { type, previewUrl }: Props = $props();

let width = $state(0);
let height = $state(0);

const ratio = $derived(width > 0 && height > 0 ? width / height : 1);
</script>

{#if previewUrl !== null && showsPreview(type, previewUrl)}
    <img
    class="media-picture"
    src={previewUrl}
    alt=""
    style:--ratio={ratio}
    style:visibility={width === 0 ? "hidden" : undefined}
    bind:naturalWidth={width}
    bind:naturalHeight={height}
/>
{:else}
    <span class="media-picture__icon"><MediaIcon {type} size={48} /></span>
{/if}

<style>
@layer components {
    /* The whole picture, as big as the pane around it allows. */
    .media-picture {
        display: block;
        inline-size: min(100cqi, 100cqb * var(--ratio));
        aspect-ratio: var(--ratio);
        border-radius: var(--radius-md);
        outline: 1px solid var(--image-outline);
        outline-offset: -1px;
        object-fit: contain;
    }

    .media-picture__icon {
        color: var(--muted);
    }
}
</style>
