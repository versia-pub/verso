<script lang="ts">
import { prefersReducedMotion } from "svelte/motion";
import type { MediaAttachment } from "../../api/mod.ts";
import { fileOf, loadedRatio, ratioOf } from "./slide.ts";

type Props = {
    slide: MediaAttachment;
    /** Whether it is the one in view, which is the only one that plays and shows its caption. */
    current: boolean;
    /** The picture's ratio as its tile showed it, for when its metadata has none. */
    known?: number;
};

let { slide, current, known }: Props = $props();

// The frame takes the picture's shape, which the zoom from its tile travels to.
let loaded = $state<number>();
const ratio = $derived(ratioOf(slide) ?? known ?? loaded);
const measure = ({ currentTarget }: Event): void => {
    if (currentTarget instanceof HTMLImageElement || currentTarget instanceof HTMLVideoElement) {
        loaded ??= loadedRatio(currentTarget);
    }
};
const file = $derived(fileOf(slide));
let video = $state<HTMLVideoElement>();

// Only the current gif plays.
$effect(() => {
    if (current && !prefersReducedMotion.current) video?.play().catch(() => {});
    else video?.pause();
});
// The caption below says it, so the name doesn't repeat it.
const gifName = $derived(current || !slide.description ? "Animated image" : slide.description);
</script>

<div
    class={["media-viewer__frame", ratio !== undefined && "media-viewer__frame--sized"]}
    style:--ratio={ratio}
>
    {#if slide.type === "gifv"}
        <video
            bind:this={video}
            class="media-viewer__media"
            src={file}
            poster={slide.preview_url ?? undefined}
            aria-label={gifName}
            controls={prefersReducedMotion.current}
            loop
            muted
            playsinline
            onloadedmetadata={measure}
        ></video>
    {:else}
        {#if slide.preview_url !== null}
            <img class="media-viewer__preview" src={slide.preview_url} alt="" onload={measure} />
        {/if}
        <img
            class="media-viewer__media"
            src={file}
            alt={slide.description ? "" : "Image"}
            loading="lazy"
            decoding="async"
            onload={measure}
        />
    {/if}
</div>

<style>
@layer components {
    .media-viewer__frame {
        position: relative;
        inline-size: 100cqi;
        block-size: 100cqb;
    }

    /* The picture's own shape, so it travels to and from its tile as itself. */
    .media-viewer__frame--sized {
        inline-size: min(100cqi, 100cqb * var(--ratio));
        block-size: auto;
        aspect-ratio: var(--ratio);
    }

    .media-viewer__preview,
    .media-viewer__media {
        position: absolute;
        inset: 0;
        inline-size: 100%;
        block-size: 100%;
        object-fit: contain;
    }
}
</style>
