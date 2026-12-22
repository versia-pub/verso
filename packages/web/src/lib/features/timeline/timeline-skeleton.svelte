<script lang="ts">
import SkeletonPost from "../../ui/skeleton/skeleton-post.svelte";
import SkeletonRows from "../../ui/skeleton/skeleton-rows.svelte";
</script>

<SkeletonRows label="Loading posts…">
    {#snippet row(index)}
        <SkeletonPost {index} />
    {/snippet}
</SkeletonRows>
