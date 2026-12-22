<script lang="ts">
import type { LucideIcon } from "@lucide/svelte";
import type { Snippet } from "svelte";

type Props = {
    icon: LucideIcon;
    /** Lets an article that the line isn't inside refer to it. */
    id?: string;
    /** Makes the whole line a link. */
    href?: string;
    children: Snippet;
};

let { icon: Icon, id, href, children }: Props = $props();
</script>

<!-- A link is the whole line, so it is easy to tap. -->
<svelte:element this={href === undefined ? "p" : "a"} {id} {href} class="status-line">
    <Icon class="status-line__icon" size={16} aria-hidden="true" />
    <span class="status-line__text">{@render children()}</span>
</svelte:element>

<style>
@layer components {
    .status-line {
        display: flex;
        align-items: flex-start;
        gap: var(--space-2);
        margin: 0;
        padding: var(--space-3) var(--post-inset) 0
            calc(var(--post-inset) + var(--post-avatar) + var(--post-gap));
        color: var(--muted);
        font-size: var(--text-sm);
        font-weight: 600;
        overflow-wrap: anywhere;
    }

    a.status-line {
        text-decoration: none;

        &:hover .status-line__text {
            text-decoration: underline;
        }

        /* The line runs to the screen's edges, which would clip a ring drawn outside it. */
        &:focus-visible {
            outline-offset: calc(-1 * var(--focus-width));
        }
    }

    /* An icon has no baseline, so it centres on the first line of text instead. */
    .status-line :global(.status-line__icon) {
        flex: none;
        margin-block-start: calc((1lh - 16px) / 2);
    }
}
</style>
