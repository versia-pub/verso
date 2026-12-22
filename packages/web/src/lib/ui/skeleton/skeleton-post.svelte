<script lang="ts">
import SkeletonActions from "./skeleton-actions.svelte";
import SkeletonAvatar from "./skeleton-avatar.svelte";
import SkeletonBar from "./skeleton-bar.svelte";

type Props = {
    /** Which row it is, which picks its shape. */
    index: number;
};

let { index }: Props = $props();

const SHAPES = [
    { name: "8rem", handle: "5rem", lines: ["100%", "62%"] },
    { name: "6rem", handle: "7rem", lines: ["96%", "100%", "40%"] },
    { name: "9rem", handle: "4rem", lines: ["74%"] },
    { name: "7rem", handle: "6rem", lines: ["100%", "48%"] },
];

const shape = $derived(SHAPES[index % SHAPES.length]);
</script>

<div class="skeleton-post">
    <SkeletonAvatar />
    <div class="skeleton-post__main">
        <div class="skeleton-post__header">
            <div class="skeleton-post__name">
                <SkeletonBar width={shape.name} />
            </div>
            <div class="skeleton-post__handle">
                <SkeletonBar width={shape.handle} />
            </div>
            <div class="skeleton-post__time">
                <SkeletonBar width="2rem" />
            </div>
        </div>
        <div class="skeleton-post__text">
            {#each shape.lines as width, i (i)}
                <SkeletonBar {width} />
            {/each}
        </div>
        <SkeletonActions />
    </div>
</div>

<style>
@layer components {
    .skeleton-post {
        display: flex;
        gap: var(--post-gap);
        padding: var(--space-4) var(--post-inset) var(--space-2);
    }

    .skeleton-post__main {
        display: grid;
        flex: 1;
        grid-template-columns: minmax(0, 1fr);
        align-content: start;
        gap: var(--space-1);
        min-width: 0;
    }

    .skeleton-post__header {
        display: flex;
        align-items: center;
        gap: 0.375rem;
        font-size: var(--text-meta);
    }

    .skeleton-post__name,
    .skeleton-post__handle {
        min-width: 0;
    }

    .skeleton-post__name {
        font-size: var(--text-base);
    }

    .skeleton-post__time {
        flex: none;
        margin-inline-start: auto;
        font-size: var(--text-sm);
    }

    .skeleton-post__text {
        margin-block-start: var(--space-1);
    }
}
</style>
