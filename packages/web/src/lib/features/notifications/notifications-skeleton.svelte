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

<div class="notifications-skeleton">
    <SkeletonRows label="Loading notifications…">
        {#snippet row(index)}
            <SkeletonNotification {index} {feed} {compact} />
        {/snippet}
    </SkeletonRows>
</div>

<style>
@layer components {
    /* The room and the lines of the list it stands for. */
    .notifications-skeleton {
        &:not(:has(:global(.skeleton-rows__row:first-child > .skeleton-notification__post))) {
            padding-block-start: var(--space-2);
        }

        & :global(.skeleton-rows__row) {
            border-top-width: 0;
        }

        & :global(.skeleton-rows__row:has(> .skeleton-notification__post):not(:first-child)),
        & :global(.skeleton-rows__row:has(> .skeleton-notification__post) + .skeleton-rows__row) {
            border-top-width: var(--line);
        }
    }
}
</style>
