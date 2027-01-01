<script lang="ts">
import SkeletonRows from "../../ui/skeleton/skeleton-rows.svelte";
import SkeletonRequest from "./skeleton-request.svelte";
</script>

<div class="requests-skeleton">
    <SkeletonRows label="Loading follow requests…">
        {#snippet row(index)}
            <SkeletonRequest {index} />
        {/snippet}
    </SkeletonRows>
</div>

<style>
@layer components {
    /* The room of the list it stands for, which has no lines. */
    .requests-skeleton {
        padding-block-start: var(--space-2);

        & :global(.skeleton-rows__row) {
            border-top-width: 0;
        }
    }
}
</style>
