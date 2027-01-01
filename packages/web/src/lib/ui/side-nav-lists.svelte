<script lang="ts">
import { untrack } from "svelte";
import type { ListsState } from "../features/lists/lists-state.svelte.ts";
import { listHref } from "../features/lists/names.ts";
import { useApp } from "./app-context.ts";
import { onNavClick } from "./nav-click.ts";

type Props = {
    lists: ListsState;
    pathname: string;
    /** Refreshes the page, if it can. A click on its link does that at the top. */
    onrefresh?: () => void;
};

let { lists, pathname, onrefresh }: Props = $props();

const app = useApp();
const connection = $derived(app.live?.state);

// A failure shows on the pages of the lists, so here it is only tried again with the connection.
$effect(() => {
    const { task } = lists;
    void connection;

    untrack(() => {
        if (task.status === "idle" || task.status === "failed") void task.run();
    });
});
</script>

{#if lists.lists.length > 0}
    <ul class="side-nav-lists" aria-label="Your lists">
        {#each lists.lists as { id, title } (id)}
            {@const href = listHref(id)}
            <li>
                <a
                    class="side-nav-lists__link"
                    {href}
                    {title}
                    onclick={(event) => onNavClick(event, { href }, pathname, onrefresh)}
                    aria-current={href === pathname ? "page" : undefined}
                >
                    <span class="truncate" dir="auto">{title}</span>
                </a>
            </li>
        {/each}
    </ul>
{/if}

<style>
@layer components {
    .side-nav-lists {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        margin-block-end: var(--space-1);
        padding-inline-start: calc(var(--side-nav-inset) + var(--side-nav-lead));
    }

    .side-nav-lists__link {
        display: flex;
        align-items: center;
        padding: var(--space-1) var(--space-2);
        border-radius: var(--radius-md);
        color: var(--muted);
        text-decoration: none;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            color var(--duration-fast) var(--ease-out);

        @media (pointer: coarse) {
            min-height: var(--size-touch);
        }

        @media (hover: hover) {
            &:hover {
                background: var(--hover);
                color: var(--text);
            }
        }

        &:active {
            background: var(--press);
            color: var(--text);
        }
    }

    .side-nav-lists__link[aria-current="page"] {
        background: var(--accent-soft);
        color: var(--text);

        &:active {
            background: var(--accent-strong);
        }

        /* Forced colors drop the background. The focus ring is an outline too, so it wins. */
        @media (forced-colors: active) {
            &:not(:focus-visible) {
                outline: var(--line) solid Highlight;
                outline-offset: calc(-1 * var(--line));
            }
        }
    }
}
</style>
