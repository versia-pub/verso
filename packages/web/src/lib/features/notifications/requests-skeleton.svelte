<script lang="ts">
import SkeletonRows from "../../ui/skeleton/skeleton-rows.svelte";
import SkeletonRequest from "./skeleton-request.svelte";
</script>

<SkeletonRows label="Loading follow requests…">
    {#snippet row(index)}
        <SkeletonRequest {index} />
    {/snippet}
</SkeletonRows>
