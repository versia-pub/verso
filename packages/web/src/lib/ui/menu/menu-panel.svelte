<script lang="ts">
import type { Snippet } from "svelte";
import { keepFocus } from "../keep-focus.ts";

type Props = {
    title: string;
    /** A muted line under the title. */
    description?: string;
    /** The item that opened the panel, which gets focus back when the panel goes. */
    opener: () => HTMLElement | undefined;
    children?: Snippet;
    /** The buttons at the end. */
    actions: Snippet;
};

let { title, description, opener, children, actions }: Props = $props();

const id = $props.id();

// A panel starts with focus on its first control.
const focusFirst = (panel: HTMLElement): void => {
    panel.querySelector<HTMLElement>("input, button")?.focus();
};
</script>

<div class="menu-panel" role="group" aria-labelledby="{id}-title"
    {@attach focusFirst}
    {@attach keepFocus(() => opener())}>
    <p class="menu-panel__title" id="{id}-title">{title}</p>
    {#if description !== undefined}
        <p class="menu-panel__text">{description}</p>
    {/if}
    {@render children?.()}
    <div class="menu-panel__actions">
        {@render actions()}
    </div>
</div>

<style>
@layer components {
    .menu-panel {
        display: grid;
        /* Large text wraps instead of widening the panel past the menu. */
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-2);
        padding: var(--space-2) var(--space-3);
    }

    .menu-panel__title {
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--text-lg);
        font-weight: 700;
        overflow-wrap: anywhere;
    }

    .menu-panel__text {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .menu-panel__actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: var(--space-2);
        margin-block-start: var(--space-1);
    }
}
</style>
