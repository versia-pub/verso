<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAnchorAttributes } from "svelte/elements";

type Props = HTMLAnchorAttributes & {
    /** Makes it a link. */
    href?: string;
    /** Added to its own; to override a property set here, style it as `.parent :global(.class)`. */
    class?: HTMLAnchorAttributes["class"];
    children: Snippet;
};

let { href, children, class: className, ...rest }: Props = $props();
</script>

<svelte:element
    this={href === undefined ? "span" : "a"}
    {...rest}
    {href}
    class={["domain-chip", className]}
>
    {@render children()}
</svelte:element>

<style>
@layer components {
    .domain-chip {
        display: inline-flex;
        align-items: center;
        gap: 0.25rem;
        min-width: 0;
        padding: 1px 0.375rem;
        border-radius: var(--radius-xs);
        background: var(--soft);
        font-size: var(--text-xs);
        font-weight: 600;
    }

    a.domain-chip {
        color: inherit;
        text-decoration: underline dotted;
        text-underline-offset: 0.2em;

        &:hover,
        &:focus-visible {
            text-decoration-style: solid;
        }
    }
}
</style>
