<script lang="ts">
import Check from "@lucide/svelte/icons/check";
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import { findMenu } from "./menu-context.ts";

type Props = HTMLAttributes<HTMLElement> & {
    target?: string;
    rel?: string;
    /** Colours it as something that can't be undone. */
    danger?: boolean;
    /** Makes it a link, for something that goes to a page. */
    href?: string;
    /** Makes it a choice among the items: `true` marks the one picked. */
    checked?: boolean;
    children: Snippet;
};

let { danger = false, href, checked, children, class: className, ...rest }: Props = $props();

const menu = findMenu();
</script>

<svelte:element
    this={href === undefined ? "button" : "a"}
    role={menu?.role !== "menu" ? undefined : checked === undefined ? "menuitem" : "menuitemradio"}
    aria-checked={menu?.role === "menu" ? checked : undefined}
    tabindex={menu?.role === "menu" ? -1 : undefined}
    {...rest}
    data-menu-item=""
    {href}
    type={href === undefined ? "button" : undefined}
    class={[
        "menu-item",
        danger && "menu-item--danger",
        checked !== undefined && "menu-item--choice",
        checked && "menu-item--checked",
        className,
    ]}
>
    {@render children()}
    {#if checked}
        <Check size={20} aria-hidden="true" class="menu-item__check" />
    {/if}
</svelte:element>

<style>
@layer components {
    .menu-item {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        box-sizing: border-box;
        width: 100%;
        min-height: var(--size-target);
        padding: var(--space-2) var(--space-3);
        border-radius: var(--radius-md);
        color: var(--text);
        font: inherit;
        font-size: var(--text-md);
        font-weight: 600;
        text-align: start;
        text-decoration: none;
        transition: background-color var(--duration-fast) var(--ease-out);

        & :global(svg) {
            flex: none;
        }

        &.menu-item--danger {
            color: var(--danger);
        }

        &.menu-item--checked {
            background: var(--accent-soft);
        }

        &[aria-current="page"] {
            background: var(--accent-soft);
            color: var(--current-text);
        }

        & :global(.menu-item__check) {
            margin-inline-start: auto;
        }
    }

    :global(.menu-item--choice + .menu-item--choice) {
        margin-block-start: var(--space-1);
    }

    @media (hover: hover) {
        .menu-item:not([aria-disabled="true"], [aria-current="page"], .menu-item--checked):hover {
            background: var(--soft);
        }
    }
}
</style>
