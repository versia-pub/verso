<script lang="ts">
import CornerDownLeft from "@lucide/svelte/icons/corner-down-left";
import FileText from "@lucide/svelte/icons/file-text";
import Globe from "@lucide/svelte/icons/globe";
import Hash from "@lucide/svelte/icons/hash";
import Search from "@lucide/svelte/icons/search";
import { useApp } from "../../ui/app-context.ts";
import PersonRow from "../../ui/person.svelte";
import { personOf } from "../../ui/person.ts";
import { domainOf } from "../status/app-status.ts";
import type { SearchList, SearchRow } from "./search-rows.ts";
import { usesText } from "./tag-week.ts";

type Props = {
    /** The listbox's id, which each row's id starts with. */
    id: string;
    list: SearchList;
    /** The id of the row Enter opens. */
    highlighted: string | undefined;
    /** Whether the arrows put the highlight where it is. */
    chosen: boolean;
    /** Called as a row's link is clicked. */
    onPick: (event: MouseEvent) => void;
};

let { id, list, highlighted, chosen, onPick }: Props = $props();

const app = useApp();
</script>

{#snippet row(item: SearchRow)}
    <a
    class="search-list__row"
    class:search-list__row--highlighted={item.id === highlighted}
    id="{id}-{item.id}"
    role="option"
    aria-selected={chosen && item.id === highlighted}
    tabindex="-1"
    href={item.href}
    onclick={onPick}
>
        {#if item.kind === "person"}
            <PersonRow who={personOf(item.account.id, item.account)} domain={domainOf(app)} />
        {:else}
            <span class="search-list__tile" aria-hidden="true">
                {#if item.kind === "tag"}
                    <Hash size={20} />
                {:else if item.kind === "lookup"}
                    <Globe size={20} />
                {:else if item.kind === "page"}
                    <FileText size={20} />
                {:else}
                    <Search size={20} />
                {/if}
            </span>

            <span class="search-list__text">
                {#if item.kind === "tag"}
                    <span class="search-list__title truncate">#{item.tag.name}</span>
                    <span class="search-list__sub truncate">{usesText(item.tag)}</span>
                {:else if item.kind === "lookup"}
                    <span class="search-list__title truncate">Look up on {item.host}</span>
                    <span class="search-list__sub truncate">{item.q}</span>
                {:else if item.kind === "page"}
                    <span class="search-list__title truncate">Open this page</span>
                    <span class="search-list__sub truncate">{item.path}</span>
                {:else}
                    <span class="search-list__title truncate">{item.label}</span>
                {/if}
            </span>
        {/if}

        {#if item.id === highlighted}
            <span class="search-list__key" aria-hidden="true"><CornerDownLeft size={16} /></span>
        {/if}
    </a>
{/snippet}

{#snippet group(label: string, items: readonly SearchRow[])}
    {#if items.length > 0}
        <div role="group" aria-labelledby="{id}-{label}">
            <div class="search-list__heading group-label" id="{id}-{label}" role="presentation">{label}</div>
            {#each items as item (item.id)}
                {@render row(item)}
            {/each}
        </div>
    {/if}
{/snippet}

{#if list.last === undefined}
    <p class="search-list__note">
        People and tags show as you type.<br />
        You can also paste an address or a link.
    </p>
{:else if list.note !== undefined}
    <p class="search-list__note">{list.note}</p>
{/if}

<div
    class="search-list"
    {id}
    role="listbox"
    tabindex="-1"
    aria-label="Suggestions"
>
    {@render group("People", list.people)}
    {@render group("Tags", list.tags)}
    {#if list.last !== undefined}
        {#if list.people.length > 0 || list.tags.length > 0 || list.note !== undefined}
            <div class="search-list__rule" aria-hidden="true"></div>
        {/if}
        {@render row(list.last)}
    {/if}
</div>

<style>
@layer components {
    .search-list__note {
        margin: 0;
        padding: var(--space-3) var(--space-4) var(--space-2);
        color: var(--muted);
        font-size: var(--text-sm);
        overflow-wrap: anywhere;
    }

    .search-list__heading {
        padding: var(--space-2) var(--space-4) var(--space-1);
    }

    .search-list__rule {
        margin: var(--space-1) var(--space-4);
        border-block-start: var(--line) solid var(--border);
    }

    .search-list__row {
        --avatar-size: var(--size-avatar-sm);
        display: flex;
        align-items: center;
        gap: var(--space-3);
        min-height: var(--size-touch);
        margin: var(--space-0) var(--space-1);
        padding: var(--space-1) var(--space-3);
        border-radius: var(--radius-md);
        color: var(--text);
        font-weight: 400;
        line-height: 1.3;
        text-decoration: none;
    }

    .search-list__tile {
        --edge: var(--border);

        display: flex;
        flex: none;
        align-items: center;
        justify-content: center;
        width: var(--avatar-size);
        height: var(--avatar-size);
        border: var(--line) solid var(--edge);
        box-shadow: var(--edge-ring);
        border-radius: calc(var(--avatar-round) * 100%);
        background: var(--surface);
        color: var(--muted);
    }

    .search-list__text {
        display: grid;
        flex: 1;
        grid-template-columns: minmax(0, 1fr);
        min-width: 0;
    }

    .search-list__title {
        font-weight: 600;
    }

    .search-list__sub {
        color: var(--muted);
        font-size: var(--text-sm);
    }

    /* The return key, on the row Enter opens. */
    .search-list__key {
        --edge: var(--control-border);

        display: none;
        flex: none;
        align-items: center;
        justify-content: center;
        width: var(--size-control-sm);
        height: var(--size-icon-lg);
        border: var(--line) solid var(--edge);
        box-shadow: var(--edge-ring);
        border-radius: var(--radius-sm);
        background: var(--surface);
    }

    /* A touch screen has no key to press on a row, so none is highlighted there. */
    @media (hover: hover) and (pointer: fine) {
        .search-list__row:hover {
            background: var(--hover);
        }

        .search-list__row.search-list__row--highlighted {
            background: var(--soft);

            /* Forced colors drop the background. */
            @media (forced-colors: active) {
                outline: var(--line) solid Highlight;
            }
        }

        .search-list__key {
            display: flex;
        }
    }

    /* Below the highlight, so a press shows on that row too. */
    .search-list__row:active {
        background: var(--press);
    }

    @media (width < 43.75em) {
        .search-list__row {
            --avatar-size: var(--size-avatar);
            min-height: var(--size-row);
        }
    }
}
</style>
