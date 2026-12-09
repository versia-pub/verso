<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import { nextTab } from "./button-tabs.ts";

type Props = Omit<HTMLAttributes<HTMLDivElement>, "onselect"> & {
    /** `count` is shown after the label when above 0, and a screen reader reads it as pending. */
    tabs: readonly { id: string; label: string; count?: number }[];
    /** The id of the selected tab. */
    selected: string;
    /** Called with the id of the tab chosen, by a click or a key. */
    onselect: (id: string) => void;
    /** The tablist's accessible name. */
    label: string;
    /** Starts the ids: `${idPrefix}-tab-${id}` for a tab and `${idPrefix}-panel` for the panel it controls. */
    idPrefix: string;
};

let { tabs, selected, onselect, label, idPrefix, ...rest }: Props = $props();

let buttons = $state<HTMLElement[]>([]);

const onkeydown = (event: KeyboardEvent): void => {
    const index = tabs.findIndex(({ id }) => id === selected);
    const next = nextTab(index, tabs.length, event.key);
    if (next === undefined) return;

    event.preventDefault();
    buttons[next]?.focus();
    onselect(tabs[next].id);
};
</script>

<div {...rest} class="button-tabs" role="tablist" aria-label={label} {onkeydown}>
    {#each tabs as { id, label, count }, index (id)}
        <button
            type="button"
            role="tab"
            class="button-tabs__tab"
            id="{idPrefix}-tab-{id}"
            aria-selected={id === selected}
            aria-controls="{idPrefix}-panel"
            tabindex={id === selected ? 0 : -1}
            bind:this={buttons[index]}
            onclick={() => onselect(id)}
        >{label}{#if count !== undefined && count > 0}<span aria-hidden="true">&nbsp;· {count}</span><span class="visually-hidden">{count} pending</span>{/if}</button>
    {/each}
</div>

<style>
@layer components {
    .button-tabs {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-1);
    }

    .button-tabs__tab {
        display: flex;
        align-items: center;
        min-height: 2.75rem;
        padding: 0 0.875rem;
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--muted);
        font: inherit;
        font-weight: 600;
        cursor: pointer;
        transition: background-color var(--duration-fast) var(--ease-out);

        &[aria-selected="true"] {
            background: var(--soft);
            color: var(--text);
        }
    }

    @media (hover: hover) {
        .button-tabs__tab:not([aria-selected="true"]):hover {
            background: var(--soft);
            color: var(--text);
        }
    }
}
</style>
