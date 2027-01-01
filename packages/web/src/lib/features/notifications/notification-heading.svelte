<!--
@component
A heading between the rows of a list of notifications, as a list item.
-->
<script lang="ts">
import type { Snippet } from "svelte";

type Props = {
    level: 2 | 3;
    children: Snippet;
};

let { level, children }: Props = $props();
</script>

<li class="notification-heading" data-heading>
    <svelte:element this={`h${level}`} class="notification-heading__text group-label">
        {@render children()}
    </svelte:element>
</li>

<style>
@layer components {
    /* No line of its own, so a post under it keeps the one above itself. */
    .notification-heading {
        border-top-width: 0;
    }

    .notification-heading__text {
        padding: var(--space-2) var(--post-inset) var(--space-1);
    }
}
</style>
