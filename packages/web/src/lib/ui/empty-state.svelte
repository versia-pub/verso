<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import type { Empty } from "./empty.ts";

type Props = HTMLAttributes<HTMLDivElement> & Empty & {
    /** An action, under the hint. */
    children?: Snippet;
};

let { icon: Icon, title, hint, children, class: className, ...rest }: Props = $props();
</script>

<div class={["empty-state", className]} {...rest}>
    <span class="empty-state__icon" aria-hidden="true"><Icon size={24} /></span>
    <p class="empty-state__title">{title}</p>
    {#if hint !== undefined}
        <p class="empty-state__hint">{hint}</p>
    {/if}
    {#if children !== undefined}
        <div class="empty-state__action">{@render children()}</div>
    {/if}
</div>

<style>
@layer components {
    .empty-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: var(--space-2);
        padding-block: var(--space-6);
        padding-inline: var(--space-4);
        text-align: center;
    }

    /* Last in a column, it sits in the middle of the space left. Doubled to beat the sheet's zeroed
       last margin. */
    .empty-state:last-child:last-child {
        margin-block: auto;
    }

    .empty-state__icon {
        display: grid;
        place-items: center;
        inline-size: var(--size-touch);
        block-size: var(--size-touch);
        margin-block-end: var(--space-1);
        border-radius: 50%;
        background: var(--soft);
        color: var(--muted);
    }

    .empty-state__title {
        margin: 0;
        max-inline-size: 100%;
        color: var(--text);
        font-weight: 600;
        /* A title may quote what was searched for, which can be one long word. */
        overflow-wrap: anywhere;
    }

    .empty-state__hint {
        margin: 0;
        max-inline-size: 28ch;
        color: var(--muted);
        font-size: var(--text-sm);
        overflow-wrap: anywhere;
        text-wrap: balance;
    }

    .empty-state__action {
        margin-block-start: var(--space-2);
    }
}
</style>
