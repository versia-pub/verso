<script lang="ts">
import { untrack } from "svelte";
import { useApp } from "../../ui/app-context.ts";
import SkeletonRows from "../../ui/skeleton/skeleton-rows.svelte";
import { listPhase, listsLookup, viewerLists } from "./access.ts";
import ListRow from "./list-row.svelte";
import ListUnready from "./list-unready.svelte";
import ListsIndex from "./lists-index.svelte";

const app = useApp();

const lists = $derived(viewerLists(app));

let rows = $state<HTMLElement>();

const phase = $derived(listPhase({
    ...listsLookup(app),
    known: lists?.loaded ?? false,
    looked: true,
}));

// Each visit loads the lists again.
$effect(() => {
    const shown = lists;
    untrack(() => void shown?.task.run());
});
</script>

{#snippet skeleton()}
    <SkeletonRows label="Loading lists…">
        {#snippet row()}
            <ListRow />
        {/snippet}
    </SkeletonRows>
{/snippet}

{#if phase === "ready" && lists !== undefined}
    {#key lists}
        <ListsIndex {lists} bind:rows />
    {/key}
{:else if phase !== "ready"}
    <ListUnready {phase} {lists} missing="Page not found" {skeleton} next={() => rows} />
{/if}
