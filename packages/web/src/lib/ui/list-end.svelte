<script lang="ts">
type Props = {
    /** The element, which code can focus. */
    element?: HTMLElement;
};

let { element = $bindable() }: Props = $props();
</script>

<p class="list-end" tabindex="-1" bind:this={element}>
    You're all caught up.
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
