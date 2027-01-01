<script lang="ts">
import SkeletonAvatar from "../../ui/skeleton/skeleton-avatar.svelte";
import SkeletonBar from "../../ui/skeleton/skeleton-bar.svelte";
</script>

<!-- The shape of `reply-row.svelte`. -->
<div class="skeleton-reply-row">
    <SkeletonAvatar />
    <SkeletonBar width="10rem" />
</div>

<style>
@layer components {
    .skeleton-reply-row {
        display: flex;
        align-items: center;
        gap: var(--post-gap);
        padding: var(--row-pad) var(--post-inset);
        border-top: var(--line) solid var(--row-divider, var(--border));
    }
}
</style>
