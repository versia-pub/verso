<script lang="ts">
import type { Snippet } from "svelte";

type Props = {
    /** Replaces "You're all caught up.". */
    children?: Snippet;
};

let { children }: Props = $props();
</script>

<p class="list-end" tabindex="-1">
    {#if children}{@render children()}{:else}You're all caught up.{/if}
</p>

<style>
@layer components {
    .list-end {
        margin: 0;
        padding: var(--space-5) var(--post-inset) var(--space-2);
        border-top: 1px solid var(--border);
        color: var(--muted);
        text-align: center;
    }
}
</style>
