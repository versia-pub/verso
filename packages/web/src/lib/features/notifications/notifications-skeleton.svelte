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

<!-- The divider of the real rows. -->
<SkeletonRows
    label="Loading notifications…"
    --skeleton-divider="color-mix(in srgb, var(--text) 14%, transparent)"
>
    {#snippet row(index)}
        <SkeletonNotification {index} {feed} {compact} />
    {/snippet}
</SkeletonRows>
