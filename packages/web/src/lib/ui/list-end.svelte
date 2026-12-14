<script lang="ts">
import type { Snippet } from "svelte";

type Props = {
    /** Replaces "You're all caught up.". */
    children?: Snippet;
    /** The element, which code can focus. */
    element?: HTMLElement;
};

let { element = $bindable(), children }: Props = $props();
</script>

<p class="list-end" tabindex="-1" bind:this={element}>
    {#if children}{@render children()}{:else}You're all caught up.{/if}
</p>

<style>
@layer components {
    .list-end {
        /* Lets the divider run to the edges of the sheet, past its padding. */
        margin: 0 calc(-1 * var(--sheet-inset, var(--space-5)));
        padding-block: var(--space-5) var(--space-2);
        border-top: 1px solid var(--border);
        color: var(--muted);
        text-align: center;
    }
}
</style>
