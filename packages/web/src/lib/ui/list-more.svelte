<script lang="ts">
import Button from "./button.svelte";
import { nearEnd } from "./near-end.ts";

type Props = {
    /** Gets the next page. */
    onload: () => void;
    loading: boolean;
    /** The label of the button, like "Load older posts". */
    label: string;
    /** Whether coming near the end loads the next page by itself. */
    watch: boolean;
};

let { onload, loading, label, watch }: Props = $props();
</script>

<div class="list-more">
    <div {@attach watch && nearEnd(onload)}></div>
    <Button variant="soft" onclick={onload}>{loading ? "Loading…" : label}</Button>
</div>

<style>
@layer components {
    .list-more {
        display: flex;
        /* Lets the divider run to the edges of the sheet, past its padding. */
        margin-inline: calc(-1 * var(--sheet-inset, var(--space-5)));
        justify-content: center;
        padding-block: var(--space-4);
        border-top: 1px solid var(--border);
    }
}
</style>
