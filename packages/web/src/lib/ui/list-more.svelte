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
        justify-content: center;
        padding-block: var(--space-4);
        border-top: var(--line) solid var(--border);
    }
}
</style>
