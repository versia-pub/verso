<script lang="ts">
import SkeletonActions from "../../ui/skeleton/skeleton-actions.svelte";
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

// `post` is a mention or reply, `excerpt` a favourite or boost, `plain` a follow.
const SHAPES = [
    { kind: "excerpt", sentence: "70%" },
    { kind: "post", sentence: "55%" },
    { kind: "plain", sentence: "80%" },
    { kind: "post", sentence: "62%" },
];

const shapes = $derived(
    feed === "mentions" ? SHAPES.filter(({ kind }) => kind === "post") : SHAPES,
);
const shape = $derived(shapes[index % shapes.length]);
</script>

{#if shape.kind === "post" && !compact}
    <div class="skeleton-notification__above">
    <SkeletonAvatar size="20px" />
    <SkeletonBar width="10rem" />
</div>
    <SkeletonPost {index} />
{:else}
    <div class="skeleton-notification">
    <SkeletonAvatar />
    <div class="skeleton-notification__body">
            <SkeletonBar width={shape.sentence} />
            {#if shape.kind === "excerpt"}
                <div class="skeleton-notification__excerpt">
                    <SkeletonBar width="60%" />
                </div>
            {:else if shape.kind === "post"}
                <div>
                    <SkeletonBar width="100%" />
                    <SkeletonBar width="45%" />
                </div>
                <div class="skeleton-notification__actions">
                    <SkeletonActions />
                </div>
            {/if}
        </div>
</div>
{/if}

<style>
@layer components {
    .skeleton-notification {
        display: flex;
        gap: var(--post-gap);
        padding: var(--row-pad) var(--post-inset);
    }

    .skeleton-notification__body {
        display: grid;
        flex: 1;
        grid-template-columns: minmax(0, 1fr);
        align-content: start;
        gap: var(--space-1);
        min-width: 0;
    }

    .skeleton-notification__excerpt {
        font-size: var(--text-sm);
    }

    .skeleton-notification__actions {
        margin-block-start: var(--space-0);
    }

    .skeleton-notification__above {
        display: flex;
        align-items: center;
        gap: var(--space-1);
        padding: var(--space-3) var(--post-inset) 0;
        padding-inline-start: calc(var(--post-inset) + var(--post-avatar) + var(--post-gap));
        font-size: var(--text-sm);
    }
}
</style>
