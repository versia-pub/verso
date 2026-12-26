<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import { isPhone } from "./phone.ts";
import { closeOnLeave, closeOnPick, closeOnScrim } from "./popover-close.ts";
import { sheetDrag } from "./sheet-drag.ts";
import SheetHandle from "./sheet-handle.svelte";

type Props = HTMLAttributes<HTMLDivElement> & {
    /** The `popovertarget` of the button that opens it. */
    id: string;
    /** The `anchor-name` of that button. */
    anchor: string;
    /** Which side of the button it opens on, and so how wide it is. */
    placement: "above" | "below";
    /** `end` lines its right edge up with the button's. Above, it also fits its content. */
    align?: "start" | "end";
    /** Sits at the bottom of the page when no side has room, or without anchor positioning. */
    pinned?: boolean;
    /** Its anchor is a point, so it starts right there whatever `align` says. */
    atPoint?: boolean;
    /** Stays beside its button on phones too, where it would otherwise be a bottom sheet. */
    anchored?: boolean;
    children: Snippet;
};

let {
    id,
    anchor,
    placement,
    align = "start",
    pinned = false,
    atPoint = false,
    anchored = false,
    children,
    ...rest
}: Props = $props();

let popover = $state<HTMLDivElement>();
let sheet = $state<HTMLDivElement>();

const isSheet = (): boolean => !anchored && isPhone();
</script>

<div
    {...rest}
    {id}
    bind:this={popover}
    class="popover-surface popover-menu popover-menu--{placement}"
    class:popover-menu--pinned={pinned}
    class:popover-menu--end={align === "end" && !atPoint}
    class:popover-menu--at-point={atPoint}
    class:popover-menu--anchored={anchored}
    style:position-anchor={anchor}
    popover="auto"
    {@attach closeOnPick}
    {@attach closeOnScrim(isSheet)}
    {@attach closeOnLeave(isSheet)}
    {@attach sheetDrag({ sheet: () => sheet, isSheet, close: () => popover?.hidePopover() })}
>
    <div bind:this={sheet} class="popover-menu__sheet">
        {#if !anchored}
            <SheetHandle />
        {/if}
        <div class="popover-menu__body">
            {@render children()}
        </div>
    </div>
</div>

<style>
/* For a button too close to the middle of a narrow page to line up with either edge. */
@position-try --popover-shifted {
    left: calc(100vw - var(--space-4) - var(--popover-below-width));
}

/* For a window too short for either side of the button, which it may cover. */
@position-try --popover-pinned {
    top: auto;
    bottom: max(var(--space-4), env(safe-area-inset-bottom));
    left: min(
        anchor(left),
        calc(100vw - max(var(--space-4), env(safe-area-inset-right)) - var(--popover-below-width))
    );
    margin: 0;
}

/* The same for a menu that ends at its button's right edge. */
@position-try --popover-pinned-end {
    top: auto;
    bottom: max(var(--space-4), env(safe-area-inset-bottom));
    margin: 0;
}

@layer components {
    .popover-menu {
        max-height: calc(100dvh - 2 * var(--space-4));
        padding: var(--space-2);
        /* The items' radius plus this padding, so the corners nest. */
        border-radius: var(--radius-xl);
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
        margin: var(--space-2) 0 0;
        position-try-fallbacks:
            flip-block,
            flip-inline,
            flip-block flip-inline,
            --popover-shifted,
            flip-block --popover-shifted;

        @supports (anchor-name: --x) {
            &.popover-menu--end {
                left: auto;
                right: anchor(right);
            }
        }
    }

    .popover-menu--at-point {
        margin: 0;
    }

    /* Its own list, as Chromium tries only the first five. */
    .popover-menu--pinned {
        position-try-fallbacks:
            flip-block,
            flip-inline,
            flip-block flip-inline,
            --popover-pinned;

        &.popover-menu--end {
            position-try-fallbacks:
                flip-block,
                flip-inline,
                flip-block flip-inline,
                --popover-pinned-end;
        }
    }

    /* Without anchor positioning: above the side nav's account button, below the top bar. */
    @supports not (anchor-name: --x) {
        .popover-menu--above {
            bottom: calc(var(--space-5) + var(--size-target) + var(--space-5));
            left: max(var(--space-5), env(safe-area-inset-left));
            width: min(var(--popover-width, 15rem), calc(100vw - 2 * var(--space-4)));
            margin: 0;
        }

        .popover-menu--below {
            top: calc(var(--size-top-bar) + var(--space-2));
            left: max(var(--space-3), env(safe-area-inset-left));
            margin: 0;

            &.popover-menu--pinned {
                inset: auto 0 max(var(--space-4), env(safe-area-inset-bottom));
                margin-inline: auto;
            }
        }
    }

    /* On a phone the popover is the scrim, and the sheet inside it has the surface. */
    @media (width < 43.75em) {
        .popover-menu:not(.popover-menu--anchored) {
            inset: 0;
            width: 100%;
            height: 100%;
            max-height: none;
            margin: 0;
            padding: 0;
            /* Not `hidden`, which focusing an item would scroll while the sheet is still below. */
            overflow: clip;
            flex-direction: column;
            justify-content: flex-end;
            border: 0;
            border-radius: 0;
            background: color-mix(
                in srgb,
                var(--scrim) calc(60% * var(--sheet-shade, 1)),
                transparent
            );
            box-shadow: none;
            /* Only the sheet inside moves. */
            translate: none;
            position-try-fallbacks: none;
            /* A browser without `overlay` can't keep it on top while it leaves, so it goes at once. */
            transition: none;

            &:popover-open {
                display: flex;
                transition: background-color var(--duration-base) var(--ease-out);
            }

            &:not(:popover-open) {
                opacity: 1;
                background: transparent;
                pointer-events: none;
            }
        }

        .popover-menu:not(.popover-menu--anchored) > .popover-menu__sheet {
            display: flex;
            flex-direction: column;
            max-height: calc(100dvh - var(--space-6) - env(safe-area-inset-top));
            padding-block-end: env(safe-area-inset-bottom);
            border-block-start: 1px solid var(--pop-border);
            border-radius: var(--radius-xl) var(--radius-xl) 0 0;
            background: var(--surface);
            box-shadow: var(--shadow-pop);
            transition: translate var(--duration-spring) var(--ease-out);
        }

        .popover-menu:not(.popover-menu--anchored) .popover-menu__body {
            min-height: 0;
            /* The items' radius plus this padding, so the corners nest, with room for focus rings. */
            padding: var(--space-2);
            overflow-y: auto;
            overscroll-behavior: contain;
        }

        .popover-menu:not(.popover-menu--anchored, :popover-open) > .popover-menu__sheet {
            translate: 0 100%;
        }

        @starting-style {
            .popover-menu:not(.popover-menu--anchored):popover-open {
                opacity: 1;
                background: transparent;
            }

            .popover-menu:not(.popover-menu--anchored):popover-open > .popover-menu__sheet {
                translate: 0 100%;
            }
        }

        @supports (overlay: auto) {
            .popover-menu:not(.popover-menu--anchored, :popover-open) {
                transition:
                    background-color var(--duration-base) var(--ease-out),
                    display var(--duration-base) allow-discrete,
                    overlay var(--duration-base) allow-discrete;
            }

            .popover-menu:not(.popover-menu--anchored, :popover-open) > .popover-menu__sheet {
                transition-duration: var(--duration-base);
            }
        }
    }
}
</style>
