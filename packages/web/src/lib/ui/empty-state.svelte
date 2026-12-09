<script lang="ts">
import type { LucideIcon } from "@lucide/svelte";
import type { HTMLAttributes } from "svelte/elements";

type Props = HTMLAttributes<HTMLDivElement> & {
    icon: LucideIcon;
    title: string;
    hint?: string;
};

let { icon: Icon, title, hint, class: className, ...rest }: Props = $props();
</script>

<div class={["empty-state", className]} {...rest}>
    <span class="empty-state__icon" aria-hidden="true"><Icon size={22} /></span>
    <p class="empty-state__title">{title}</p>
    {#if hint !== undefined}
        <p class="empty-state__hint">{hint}</p>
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

    .empty-state__icon {
        display: grid;
        place-items: center;
        inline-size: 48px;
        block-size: 48px;
        margin-block-end: var(--space-1);
        border-radius: 50%;
        background: var(--soft);
        color: var(--muted);
    }

    .empty-state__title {
        margin: 0;
        color: var(--text);
        font-weight: 600;
    }

    .empty-state__hint {
        margin: 0;
        max-inline-size: 28ch;
        color: var(--muted);
        font-size: var(--text-sm);
        text-wrap: balance;
    }
}
</style>
