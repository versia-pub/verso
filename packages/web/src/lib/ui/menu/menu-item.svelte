<script lang="ts">
import Check from "@lucide/svelte/icons/check";
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import OptionText from "../option-text.svelte";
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

const id = $props.id();
const menu = findMenu();
</script>

<svelte:element
    this={href === undefined ? "button" : "a"}
    role={menu?.role !== "menu" ? undefined : checked === undefined ? "menuitem" : "menuitemradio"}
    aria-checked={menu?.role === "menu" ? checked : undefined}
    tabindex={menu?.role === "menu" ? -1 : undefined}
    aria-describedby={description === undefined ? undefined : id}
    {...rest}
    data-menu-item=""
    {href}
    type={href === undefined ? "button" : undefined}
    class={[
        "menu-item",
        danger && "menu-item--danger",
        checked && "menu-item--checked",
        className,
    ]}
>
    {@render icon?.()}
    {#if description === undefined}
        {@render children()}
    {:else}
        <OptionText {id} {description}>{@render children()}</OptionText>
    {/if}
    {#if checked}
        <Check size={16} aria-hidden="true" class="menu-item__check" />
    {/if}
</svelte:element>

<style>
@layer components {
    .menu-item {
        --menu-icon: var(--muted);

        display: flex;
        align-items: center;
        gap: var(--space-3);
        box-sizing: border-box;
        width: 100%;
        min-height: var(--size-target);
        padding: var(--space-1) var(--space-3);
        border-radius: var(--radius-md);
        color: var(--text);
        text-align: start;
        text-decoration: none;
        overflow-wrap: anywhere;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            color var(--duration-fast) var(--ease-out);

        & :global(svg) {
            flex: none;
        }

        & :global(.lucide) {
            color: var(--menu-icon);

            /* An icon with a colour of its own would keep it. */
            @media (forced-colors: active) {
                color: inherit;
            }
        }

        /* Centred on the 16px icons' column, so labels line up. */
        & :global(.avatar) {
            margin-inline: calc((var(--size-icon-sm) - var(--avatar-size)) / 2);
        }

        &.menu-item--danger {
            --menu-icon: currentcolor;

            color: var(--danger);
        }

        &.menu-item--checked {
            --menu-icon: var(--link);
        }

        &[aria-current="page"] {
            --menu-icon: var(--link);

            background: var(--accent-soft);

            & :global(.lucide) {
                --stroke: var(--stroke-icon-on);

                fill: color-mix(in srgb, currentcolor 22%, transparent);
            }

            /* Forced colors drop the background. The focus ring is an outline too, so it wins. */
            @media (forced-colors: active) {
                &:not(:focus-visible) {
                    outline: var(--line) solid Highlight;
                    outline-offset: calc(-1 * var(--line));
                }
            }
        }

        & :global(.menu-item__check) {
            margin-inline-start: auto;
        }
    }

    @media (hover: hover) {
        .menu-item:not([aria-disabled="true"], [aria-current="page"]):hover {
            background: var(--hover);
        }

        .menu-item[aria-current="page"]:hover {
            background: color-mix(in oklab, var(--accent-soft) 94%, var(--text));
        }
    }

    .menu-item:not([aria-disabled="true"]):active {
        background: var(--press);
    }

    .menu-item[aria-current="page"]:not([aria-disabled="true"]):active {
        background: var(--accent-strong);
    }
}
</style>
