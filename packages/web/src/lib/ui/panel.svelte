<!--
@component
The box pages and sidebars are made of: a bar, content and sometimes a foot.
-->
<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";

type Props = HTMLAttributes<HTMLElement> & {
    /** What the bar holds. */
    bar: Snippet;
    children: Snippet;
    /** A last row, under a line. */
    foot?: Snippet;
};

let { bar, children, foot, class: className, ...rest }: Props = $props();
</script>

<section {...rest} class={["panel", className]}>
    <div class="panel__bar">
        {@render bar()}
    </div>
    {@render children()}
    {#if foot}
        <div class="panel__foot">
            {@render foot()}
        </div>
    {/if}
</section>

<style>
@layer components {
    /* Clip, not hidden, which would make a scroller and keep what's inside from sticking to the
       window. */
    .panel {
        --edge: var(--border);
        /* The bar's line is the first row's divider. */
        --first-divider: transparent;

        display: flex;
        flex-direction: column;
        overflow: clip;
        border: var(--line) solid var(--edge);
        box-shadow: var(--edge-ring);
        border-radius: var(--radius-lg);
        background: var(--surface);
    }

    .panel__bar {
        display: flex;
        flex: none;
        align-items: center;
        gap: var(--space-2);
        min-block-size: var(--size-bar);
        padding-inline: var(--post-inset) calc(var(--post-inset) - var(--space-2));
        border-block-end: var(--line) solid var(--border);
    }

    .panel__foot {
        display: flex;
        flex: none;
        align-items: center;
        min-block-size: var(--size-foot);
        padding-inline: var(--post-inset);
        border-block-start: var(--line) solid var(--border);
    }

    /* What a panel's content scrolls in from 700px wide. Narrower, the window scrolls. */
    :global(.panel__scroll) {
        display: flex;
        flex: 1 0 auto;
        flex-direction: column;
    }

    @media screen and (width >= 43.75em) {
        :global(.panel__scroll) {
            --ring-room: calc(var(--focus-width) + var(--focus-offset));

            /* Holds what is placed absolutely in it, which would else make the window scroll. */
            position: relative;
            flex: 1 1 0;
            min-height: 0;
            overflow: hidden auto;
            overscroll-behavior: contain;
            scroll-padding-block: var(--ring-room);
            scrollbar-width: none;
        }

        /* Browsers can put a box that scrolls in the Tab order, and the panel clips a ring outside. */
        :global(.panel__scroll:focus-visible) {
            outline-offset: calc(-1 * var(--focus-width));
        }

        :global(.panel__scroll:last-child) {
            border-end-start-radius: calc(var(--radius-lg) - var(--line));
            border-end-end-radius: calc(var(--radius-lg) - var(--line));
        }

        :global(:root.overlay-scrollbars .panel__scroll) {
            scrollbar-width: auto;
        }
    }
}
</style>
