<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";

type Props = HTMLAttributes<HTMLDivElement> & {
    /** The `popovertarget` of the button that opens it. */
    id: string;
    /** The `anchor-name` of that button, like `--account-menu`. */
    anchor: string;
    /** Which side of the button it opens on, and so how wide it is. */
    placement: "above" | "below";
    /** Above only: `end` lines its right edge up with the button's and fits its content. */
    align?: "start" | "end";
    /** Without anchor positioning, sits at the bottom of the page like a small sheet. */
    sheet?: boolean;
    children: Snippet;
};

let { id, anchor, placement, align = "start", sheet = false, children, ...rest }: Props = $props();

// Native popovers stay open when a link inside them is followed.
const closeOnPick = (popover: HTMLElement): () => void => {
    const onclick = (event: Event): void => {
        if (
            event.target instanceof Element &&
            event.target.closest('a, button:not([aria-disabled="true"])') !== null &&
            event.target.closest("[data-keep-open]") === null
        ) {
            popover.hidePopover();
        }
    };
    popover.addEventListener("click", onclick);

    return () => popover.removeEventListener("click", onclick);
};
</script>

<div
    {...rest}
    {id}
    class="popover-menu popover-menu--{placement}"
    class:popover-menu--sheet={sheet}
    class:popover-menu--end={align === "end"}
    style:position-anchor={anchor}
    popover="auto"
    {@attach closeOnPick}
>
    {@render children()}
</div>

<style>
/* For a button too close to the middle of a narrow page to line up with either edge. */
@position-try --popover-shifted {
    left: calc(100vw - var(--space-4) - var(--popover-below-width));
}

@layer components {
    .popover-menu {
        position: fixed;
        inset: auto;
        max-height: calc(100dvh - 2 * var(--space-4));
        padding: var(--space-2);
        overflow-y: auto;
        border: 1px solid var(--border);
        /* The items' radius plus this padding, so the corners nest. */
        border-radius: var(--radius-xl);
        background: var(--surface);
        color: var(--text);
        box-shadow: var(--shadow-pop);
        overscroll-behavior: contain;
        transition:
            opacity var(--duration-base) var(--ease-out),
            display var(--duration-base) allow-discrete,
            overlay var(--duration-base) allow-discrete;

        &:not(:popover-open) {
            opacity: 0;
        }

        @starting-style {
            &:popover-open {
                opacity: 0;
            }
        }
    }

    /* A menu above is as wide as its button unless its parent sets `--popover-width`, and stays on the page. */
    .popover-menu--above {
        --popover-above-width: min(
            var(--popover-width, anchor-size(width)),
            calc(100vw - 2 * var(--space-4))
        );

        bottom: anchor(top);
        left: min(anchor(left), calc(100vw - var(--space-4) - var(--popover-above-width)));
        width: var(--popover-above-width);
        margin: 0 0 var(--space-2);
        position-try-fallbacks: flip-block;

        @supports (anchor-name: --x) {
            &.popover-menu--end {
                left: auto;
                right: anchor(right);
                width: max-content;
            }
        }
    }

    /* A menu below is 18rem wide unless its parent sets `--popover-width`. */
    .popover-menu--below {
        --popover-below-width: min(
            var(--popover-width, 18rem),
            calc(100vw - 2 * var(--space-4))
        );

        top: anchor(bottom);
        left: anchor(left);
        width: var(--popover-below-width);
        margin: var(--space-1) 0 0;
        position-try-fallbacks:
            flip-block,
            flip-inline,
            flip-block flip-inline,
            --popover-shifted,
            flip-block --popover-shifted;
    }

    /* Without anchor positioning: above the side nav's account button, below the top bar. */
    @supports not (anchor-name: --x) {
        .popover-menu--above {
            bottom: calc(var(--space-5) + var(--size-target) + var(--space-5));
            left: var(--space-5);
            width: min(var(--popover-width, 15rem), calc(100vw - 2 * var(--space-4)));
            margin: 0;
        }

        .popover-menu--below {
            top: calc(var(--size-top-bar) + var(--space-1));
            left: var(--space-3);
            margin: 0;

            &.popover-menu--sheet {
                inset: auto 0 var(--space-4);
                margin-inline: auto;
            }
        }
    }
}
</style>
