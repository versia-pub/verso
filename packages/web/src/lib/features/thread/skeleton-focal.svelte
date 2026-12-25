<script lang="ts">
import SkeletonActions from "../../ui/skeleton/skeleton-actions.svelte";
import SkeletonAvatar from "../../ui/skeleton/skeleton-avatar.svelte";
import SkeletonBar from "../../ui/skeleton/skeleton-bar.svelte";
</script>

<!-- The shape of the post a thread is about, as `status.svelte` draws it when `focal`. -->
<div class="skeleton-focal">
    <SkeletonAvatar />
    <div class="skeleton-focal__header">
        <div class="skeleton-focal__name">
            <SkeletonBar width="10rem" />
        </div>
        <div class="skeleton-focal__handle">
            <SkeletonBar width="6rem" />
        </div>
    </div>
    <div class="skeleton-focal__text">
        <SkeletonBar width="100%" />
        <SkeletonBar width="92%" />
        <SkeletonBar width="56%" />
    </div>
    <div class="skeleton-focal__meta">
        <SkeletonBar width="14rem" />
    </div>
    <div class="skeleton-focal__actions">
        <SkeletonActions />
    </div>
</div>

<style>
@layer components {
    .skeleton-focal {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        align-items: start;
        gap: var(--space-2) var(--post-gap);
        padding: var(--space-4) var(--post-inset) var(--space-2);
    }

    .skeleton-focal__header {
        align-self: center;
    }

    .skeleton-focal__name {
        font-size: var(--text-xl);
    }

    .skeleton-focal__handle {
        font-size: var(--text-meta);
    }

    .skeleton-focal__text,
    .skeleton-focal__meta,
    .skeleton-focal__actions {
        grid-column: 1 / -1;
    }

    .skeleton-focal__text {
        padding-block-start: var(--space-1);
        font-size: var(--post-focal-text);
    }

    .skeleton-focal__meta {
        font-size: var(--text-meta);
    }
}
</style>
