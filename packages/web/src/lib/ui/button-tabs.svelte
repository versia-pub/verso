<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import { rove } from "./roving.ts";
import TabLabel from "./tab-label.svelte";
import "./tab.css";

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
</script>

<div
    {...rest}
    class="button-tabs"
    role="tablist"
    aria-label={label}
    {@attach rove("[role=tab]", "horizontal", (tab) => tab.click())}
>
    {#each tabs as { id, label, count } (id)}
        <button
            type="button"
            role="tab"
            class="tab"
            id="{idPrefix}-tab-{id}"
            aria-selected={id === selected}
            aria-controls="{idPrefix}-panel"
            tabindex={id === selected ? 0 : -1}
            onclick={() => onselect(id)}
        ><TabLabel {label} {count} /></button>
    {/each}
</div>

<style>
@layer components {
    .button-tabs {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-1);
        /* A parent with a taller row sets this, and the tabs share it when they wrap. */
        min-height: var(--tabs-height, 0);
    }
}
</style>
