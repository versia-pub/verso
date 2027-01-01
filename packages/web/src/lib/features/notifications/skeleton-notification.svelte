<script lang="ts">
import SkeletonAvatar from "../../ui/skeleton/skeleton-avatar.svelte";
import SkeletonBar from "../../ui/skeleton/skeleton-bar.svelte";
import SkeletonPost from "../../ui/skeleton/skeleton-post.svelte";

type Props = {
    /** Which row it is, which picks its shape. */
    index: number;
    /** The feed it stands in for. Every mention is a post. */
    feed: "all" | "mentions";
    /** Takes the shapes of the side panel's rows. */
    compact?: boolean;
};

let { index, feed, compact = false }: Props = $props();

// `post` is a mention or reply, `row` anything else, and `what` is the second line's bar.
const SHAPES = [
    { kind: "row", name: "8rem", what: "70%" },
    { kind: "post", name: "6rem", what: "100%" },
    { kind: "row", name: "10rem", what: "40%" },
    { kind: "post", name: "7rem", what: "90%" },
];

const shapes = $derived(
    feed === "mentions" ? SHAPES.filter(({ kind }) => kind === "post") : SHAPES,
);
const shape = $derived(shapes[index % shapes.length]);
</script>

{#if shape.kind === "post" && !compact}
    <div class="skeleton-notification__post">
    <div class="skeleton-notification__above">
        <SkeletonAvatar size="20px" />
        <SkeletonBar width="10rem" />
    </div>
    <SkeletonPost {index} />
</div>
{:else}
    <div class="skeleton-notification">
    <SkeletonAvatar />
    <div class="skeleton-notification__body">
            <SkeletonBar width={shape.name} />
            <SkeletonBar width={shape.what} />
            {#if shape.kind === "post"}
                <SkeletonBar width="45%" />
            {/if}
        </div>
</div>
{/if}

<style>
@layer components {
    .skeleton-notification {
        display: flex;
        gap: var(--space-3);
        padding: var(--space-2) var(--post-inset);
    }

    .skeleton-notification__body {
        display: grid;
        flex: 1;
        grid-template-columns: minmax(0, 1fr);
        align-content: start;
        min-width: 0;
    }

    .skeleton-notification__above {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding: var(--space-3) var(--post-inset) 0;
    }
}
</style>
