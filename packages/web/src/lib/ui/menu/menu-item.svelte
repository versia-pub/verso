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
    /** Drawn before the label. */
    icon?: Snippet;
    /** A second, muted line under the label. */
    description?: string;
    /** The label. */
    children: Snippet;
};

let {
    danger = false,
    href,
    checked,
    icon,
    description,
    children,
    class: className,
    ...rest
}: Props = $props();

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
    {@render icon?.()}
    {#if description === undefined}
        {@render children()}
    {:else}
        <span class="menu-item__text">
            <span class="menu-item__label">{@render children()}</span>
            <span class="menu-item__description">{description}</span>
        </span>
    {/if}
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
        overflow-wrap: anywhere;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            color var(--duration-fast) var(--ease-out);

        & :global(svg) {
            flex: none;
        }

        /* Centred on the 20px icons' column, so labels line up. */
        & :global(.avatar) {
            margin-inline: calc((20px - var(--avatar-size)) / 2);
        }

        &.menu-item--danger {
            color: var(--danger);
        }

        &.menu-item--checked {
            background: var(--accent-soft);
        }

        &[aria-current="page"] {
            background: var(--accent);
            color: var(--on-accent);

            /* Forced colors drop the background, so the border shows the state there. */
            @media (forced-colors: active) {
                border: 1px solid Highlight;
            }
        }

        & :global(.menu-item__check) {
            margin-inline-start: auto;
        }
    }

    .menu-item__text {
        display: grid;
        flex: 1;
        font-weight: 400;
        text-wrap: pretty;
    }

    .menu-item__label {
        font-weight: 600;
    }

    .menu-item__description {
        color: var(--muted);
        font-size: var(--text-sm);
    }

    /* `--muted` is under 4.5:1 on the checked row in dark. */
    .menu-item--checked .menu-item__description {
        color: var(--text);
    }

    :global(.menu-item--choice + .menu-item--choice) {
        margin-block-start: var(--space-1);
    }

    @media (hover: hover) {
        .menu-item:not([aria-disabled="true"], [aria-current="page"], .menu-item--checked):hover {
            background: var(--hover);
        }

        .menu-item[aria-current="page"]:hover {
            background: var(--accent-hover);
        }
    }

    .menu-item:not([aria-disabled="true"]):active {
        background: var(--press);
    }

    .menu-item--checked:not([aria-disabled="true"]):active {
        background: var(--accent-strong);
    }

    .menu-item[aria-current="page"]:not([aria-disabled="true"]):active {
        background: var(--accent-press);
    }
}
</style>
