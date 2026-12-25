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

<!-- The shape of a post in a list, as `status.svelte` draws it when stacked. -->
<div class="skeleton-post">
    <SkeletonAvatar />
    <div class="skeleton-post__header">
        <div class="skeleton-post__name">
            <SkeletonBar width={shape.name} />
        </div>
        <div class="skeleton-post__time">
            <SkeletonBar width="2rem" />
        </div>
        <div class="skeleton-post__handle">
            <SkeletonBar width={shape.handle} />
        </div>
    </div>
    <div class="skeleton-post__text">
        {#each shape.lines as width, i (i)}
            <SkeletonBar {width} />
        {/each}
    </div>
    <div class="skeleton-post__actions">
        <SkeletonActions />
    </div>
</div>

<style>
@layer components {
    .skeleton-post {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        align-items: start;
        gap: var(--space-1) var(--post-gap);
        padding: var(--space-4) var(--post-inset) var(--space-2);
    }

    .skeleton-post__header {
        display: flex;
        flex-wrap: wrap;
        align-content: center;
        align-items: center;
        align-self: center;
        column-gap: 0.375rem;
        min-height: var(--post-avatar);
        font-size: var(--text-meta);
        line-height: 1.35;
    }

    .skeleton-post__name {
        flex: 1 1 0;
        min-width: 0;
        font-size: var(--text-base);
    }

    .skeleton-post__time {
        margin-inline-start: auto;
        font-size: var(--text-sm);
    }

    .skeleton-post__handle {
        flex-basis: 100%;
        min-width: 0;
    }

    .skeleton-post__text,
    .skeleton-post__actions {
        grid-column: 1 / -1;
    }

    .skeleton-post__text {
        padding-block-start: var(--space-1);
    }
}
</style>
