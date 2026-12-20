<script lang="ts">
import { type Snippet, untrack } from "svelte";
import { useFeedWindow } from "./feed-window.svelte.ts";

type Props = {
    /** Tells the row apart in its feed, and keys its height. */
    id: string;
    /** The row's content, which is left out while the row is far off screen. */
    children: Snippet;
};

let { id, children }: Props = $props();

const feedWindow = useFeedWindow();
// A row keeps its id, since each is keyed by it.
const row = untrack(() => feedWindow.row(id));
</script>

<div
    class="feed-row"
    style:height={row.shown ? undefined : `${row.height}px`}
    {@attach (element) => feedWindow.attach(row, element)}
>
    {#if row.shown}
        {@render children()}
    {/if}
</div>

<style>
@layer components {
    /* Keeps the margins of the content inside the box that is measured. */
    .feed-row {
        display: flow-root;
    }
}
</style>
