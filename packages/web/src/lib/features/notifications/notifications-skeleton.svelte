<script lang="ts">
import SkeletonRows from "../../ui/skeleton/skeleton-rows.svelte";
import SkeletonNotification from "./skeleton-notification.svelte";

type Props = {
    /** The feed that loads, which decides the kinds of rows. */
    feed: "all" | "mentions";
    /** Shows rows shaped like the side panel's. */
    compact?: boolean;
};

let { feed, compact = false }: Props = $props();
</script>

<SkeletonRows label="Loading notifications…">
    {#snippet row(index)}
        <SkeletonNotification {index} {feed} {compact} />
    {/snippet}
</SkeletonRows>
