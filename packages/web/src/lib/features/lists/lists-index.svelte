<script lang="ts">
import ListIcon from "@lucide/svelte/icons/list";
import { usePageRefresh } from "../../app/page-refresh.svelte.ts";
import { usePageTopBar } from "../../app/page-top-bar.svelte.ts";
import EmptyState from "../../ui/empty-state.svelte";
import TimelineName from "../timeline/timeline-name.svelte";
import TimelineSheet from "../timeline/timeline-sheet.svelte";
import ListRow from "./list-row.svelte";
import type { ListsState } from "./lists-state.svelte.ts";

type Props = {
    /** Loaded lists. */
    lists: ListsState;
};

let { lists }: Props = $props();

const TITLE = "Lists";

/** The lists whose members this visit has asked for. */
const asked = new Set<string>();

const ask = (id: string): void => {
    asked.add(id);
    void lists.members(id).task.run();
};

usePageTopBar(() => ({ title: TITLE, back: null }));
usePageRefresh(() => {
    const shown = lists;

    return () => shown.refresh(asked);
});
</script>

<TimelineSheet title={TITLE}>
    {#snippet header()}
        <TimelineName name={TITLE} />
    {/snippet}

    {#if lists.lists.length === 0}
        <EmptyState
            icon={ListIcon}
            title="No lists yet"
            hint="A list is a timeline of the people you pick. Only you can see it."
        />
    {:else}
        <ul class="lists-index" aria-label="Your lists">
            {#each lists.lists as list (list.id)}
                <li class="lists-index__item">
                    <ListRow {list} members={lists.members(list.id)} onnear={() => ask(list.id)} />
                </li>
            {/each}
        </ul>
    {/if}
</TimelineSheet>

<style>
@layer components {
    .lists-index {
        margin: 0;
        padding: 0;
        border-top: 1px solid var(--border);
        list-style: none;

        /* The top bar's line is over the first row. */
        @media (width < 43.75em) {
            border-top-color: transparent;
        }
    }

    .lists-index__item {
        border-bottom: 1px solid var(--border);
    }
}
</style>
