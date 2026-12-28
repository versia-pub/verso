<script lang="ts">
import ListIcon from "@lucide/svelte/icons/list";
import Plus from "@lucide/svelte/icons/plus";
import { usePageRefresh } from "../../app/page-refresh.svelte.ts";
import { usePageTopBar } from "../../app/page-top-bar.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import EmptyState from "../../ui/empty-state.svelte";
import TimelineName from "../timeline/timeline-name.svelte";
import TimelineSheet from "../timeline/timeline-sheet.svelte";
import ListRow from "./list-row.svelte";
import type { ListsState } from "./lists-state.svelte.ts";

type Props = {
    /** Loaded lists. */
    lists: ListsState;
    /** The rows, for focus. */
    rows?: HTMLElement;
};

let { lists, rows = $bindable() }: Props = $props();

const TITLE = "Lists";

const app = useApp();

const newList = (): void => app.listEditor.open({});

/** The lists whose members this visit has asked for. */
const asked = new Set<string>();

const ask = (id: string): void => {
    asked.add(id);
    void lists.members(id).task.run();
};

// Without lists, the empty state has the one button.
usePageTopBar(() => ({
    title: TITLE,
    back: null,
    action: lists.lists.length > 0 ? { label: "New list", onclick: newList } : undefined,
}));
usePageRefresh(() => {
    const shown = lists;

    return () => shown.refresh(asked);
});
</script>

<TimelineSheet title={TITLE}>
    {#snippet header()}
        <div class="lists-index__head">
            <TimelineName name={TITLE} />
            {#if lists.lists.length > 0}
                <Button variant="soft" size="small" onclick={newList}>
                    <Plus size={16} aria-hidden="true" />
                    New list
                </Button>
            {/if}
        </div>
    {/snippet}

    {#if lists.lists.length === 0}
        <EmptyState
            icon={ListIcon}
            title="No lists yet"
            hint="A list is a timeline of the people you pick. Only you can see it."
        >
            <Button variant="strong" onclick={newList}>
                <Plus size={16} aria-hidden="true" />
                New list
            </Button>
        </EmptyState>
    {:else}
        <ul class="lists-index rows" aria-label="Your lists" tabindex="-1" bind:this={rows}>
            {#each lists.lists as list (list.id)}
                <li>
                    <ListRow {list} members={lists.members(list.id)} onnear={() => ask(list.id)} />
                </li>
            {/each}
        </ul>
    {/if}
</TimelineSheet>

<style>
@layer components {
    .lists-index__head {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding-inline-end: var(--post-inset);

        & :global(.timeline-name) {
            flex: 1;
            min-inline-size: 0;
        }

        /* The phone's top bar has the name and the button. */
        @media (width < 43.75em) {
            display: none;
        }
    }

    /* Closes the last row. */
    .lists-index {
        border-bottom: var(--line) solid var(--border);
        outline-offset: calc(-1 * var(--focus-width));
    }
}
</style>
