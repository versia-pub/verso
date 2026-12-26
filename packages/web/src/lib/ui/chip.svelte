<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAnchorAttributes } from "svelte/elements";

type Props = HTMLAnchorAttributes & {
    /** Makes it a link. */
    href?: string;
    /** Small sits in a line of text, medium stands on its own. */
    size?: "small" | "medium";
    /** Added to its own; to override a property set here, style it as `.parent :global(.class)`. */
    class?: HTMLAnchorAttributes["class"];
    children: Snippet;
};

let { href, size = "small", children, class: className, ...rest }: Props = $props();
</script>

<svelte:element
    this={href === undefined ? "span" : "a"}
    {...rest}
    {href}
    class={["chip", `chip--${size}`, className]}
>
    {@render children()}
</svelte:element>

<style>
@layer components {
    .chip {
        display: inline-flex;
        align-items: center;
        min-width: 0;
        /* A pill on one line, and still a rounded box where long text wraps to two. */
        border-radius: var(--radius-lg);
        background: var(--soft);
    }

    .chip--small {
        gap: var(--space-1);
        padding: 1px 0.5rem;
        font-size: var(--text-xs);
        font-weight: 600;
    }

    .chip--medium {
        gap: var(--space-1);
        padding: var(--space-1) var(--space-2);
        font-size: var(--text-sm);
    }

    a.chip {
        color: inherit;
        text-decoration: none;
        text-underline-offset: var(--underline-offset);
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:hover,
        &:focus-visible {
            text-decoration: underline;
        }

        &:active {
            background: color-mix(in oklab, var(--soft) 88%, var(--text));
            scale: var(--scale-press);
        }
    }
}
</style>
