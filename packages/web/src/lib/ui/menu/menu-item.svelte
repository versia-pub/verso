<script lang="ts">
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
    children: Snippet;
};

let { danger = false, href, children, class: className, ...rest }: Props = $props();

const menu = findMenu();
</script>

<svelte:element
    this={href === undefined ? "button" : "a"}
    role={menu?.role === "menu" ? "menuitem" : undefined}
    {...rest}
    data-menu-item=""
    {href}
    type={href === undefined ? "button" : undefined}
    class={["menu-item", danger && "menu-item--danger", className]}
>
    {@render children()}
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
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--text);
        font: inherit;
        font-weight: 600;
        text-align: start;
        text-decoration: none;
        cursor: pointer;
        transition: background-color var(--duration-fast) var(--ease-out);

        & :global(svg) {
            flex: none;
        }

        &.menu-item--danger {
            color: var(--danger);
        }

        &[aria-disabled="true"] {
            opacity: var(--opacity-disabled);
            cursor: default;
        }
    }

    @media (hover: hover) {
        .menu-item:not([aria-disabled="true"]):hover {
            background: var(--soft);
        }
    }
}
</style>
