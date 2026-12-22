<script lang="ts">
import SkeletonRows from "../../ui/skeleton/skeleton-rows.svelte";
import SkeletonRequest from "./skeleton-request.svelte";
</script>

<!-- The divider of the real rows. -->
<SkeletonRows
    label="Loading follow requests…"
    --skeleton-divider="color-mix(in srgb, var(--text) 14%, transparent)"
>
    {#snippet row(index)}
        <SkeletonRequest {index} />
    {/snippet}
</SkeletonRows>
