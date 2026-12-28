<!--
@component
The title, scrolling body and footer inside a `Modal`, whose `style` may set `--dialog-body-min`,
the body's least height before the title scrolls with it, and `--dialog-gap`, between its children.
-->
<script lang="ts">
import X from "@lucide/svelte/icons/x";
import type { Snippet } from "svelte";
import Button from "./button.svelte";
import ScrollFade from "./scroll-fade.svelte";

type Props = {
    /** The title gets `{id}-title` and the intro `{id}-intro`, for the dialog to point at. */
    id: string;
    title?: string;
    /** In place of the title, to be the dialog's name with an `{id}-title`. */
    heading?: Snippet;
    intro?: string;
    /** Names the body and lets the keyboard scroll it. For a body with nothing to focus. */
    bodyLabel?: string;
    /** Called by the Close button at the end of the bar. */
    onClose?: () => void;
    /** At the end of the bar, in place of Close. */
    actions?: Snippet;
    /** Between the header and the body. The dialog's own `grid-template` gives it a `picture` area. */
    picture?: Snippet;
    children: Snippet;
    footer?: Snippet;
};

let {
    id,
    title,
    heading,
    intro,
    bodyLabel,
    onClose,
    actions,
    picture,
    children,
    footer,
}: Props = $props();
</script>

<div class="dialog-frame">
    <header class="dialog-frame__header">
        <div class="dialog-frame__heading">
            {#if heading !== undefined}
                {@render heading()}
            {:else}
                <h2 class="title dialog-frame__title" id="{id}-title">{title}</h2>
            {/if}
            {#if onClose !== undefined}
                <Button
                    variant="icon"
                    class="dialog-frame__close"
                    aria-label="Close"
                    onclick={onClose}
                >
                    <X size={20} aria-hidden="true" />
                </Button>
            {:else}
                {@render actions?.()}
            {/if}
        </div>
        {#if intro !== undefined}
            <p class="dialog-frame__intro" id="{id}-intro">{intro}</p>
        {/if}
    </header>

    {@render picture?.()}

    <!-- With a label the keyboard scrolls it, as Safari doesn't focus scrollers by itself. -->
    <ScrollFade
        class="dialog-frame__body"
        role={bodyLabel === undefined ? undefined : "region"}
        aria-label={bodyLabel}
        tabindex={bodyLabel === undefined ? undefined : 0}
    >
        {@render children()}
    </ScrollFade>

    {#if footer !== undefined}
        <footer class="dialog-frame__footer">{@render footer()}</footer>
    {/if}
</div>

<style>
@layer components {
    .dialog-frame {
        --dialog-inset: var(--space-5);

        display: grid;
        /* The row has the minimum too, as a scroller's own `max-content` doesn't hold a track open. */
        grid-template:
            "header" auto
            "body" minmax(var(--dialog-body-min, 10rem), 1fr)
            "footer" auto / minmax(0, 1fr);
        /* The body scrolls. All of it does when large text leaves the body less than its minimum. */
        min-block-size: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
    }

    /* Its bottom padding and the body's top one make the gap under the bar. */
    .dialog-frame__header {
        grid-area: header;
        padding: 0 var(--dialog-inset) calc(var(--space-3) - var(--space-1));
    }

    .dialog-frame__heading {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        min-block-size: var(--size-bar);
        padding-block-start: var(--space-2);
    }

    .dialog-frame__title {
        flex: 1;
        min-inline-size: 0;
        /* One line fits the bar with it. Two keep clear of the edge and of the intro, which moves up. */
        padding-block: var(--space-2);
        overflow-wrap: break-word;
    }

    /* The 20px X ends on the inset, and its button's box hangs outside. */
    .dialog-frame__heading > :global(.dialog-frame__close) {
        flex: none;
        /* In the middle of the bar, or of the first line of a longer title. */
        align-self: flex-start;
        margin-block-start: calc((var(--size-bar) - var(--space-2) - var(--size-control)) / 2);
        margin-inline-end: calc((var(--size-icon) - var(--size-control)) / 2);
    }

    .dialog-frame__intro {
        margin: calc(-1 * var(--space-2)) 0 0;
        color: var(--muted);
    }

    .dialog-frame > :global(.dialog-frame__body) {
        grid-area: body;
        display: flex;
        flex-direction: column;
        gap: var(--dialog-gap, 0);
        min-block-size: var(--dialog-body-min, 10rem);
        /* The space at the top keeps a first field's focus ring from being clipped. */
        padding: var(--space-1) var(--dialog-inset) var(--space-5);
        /* So that a wheel over it can scroll the whole frame, which keeps it from the page. */
        overscroll-behavior: auto;

        /* Inside the dialog, which clips the ring. */
        &:focus-visible {
            outline-offset: calc(-1 * var(--focus-width));
            mask-image: none;
        }

        /* What doesn't fit scrolls rather than squashes, and long content doesn't widen it. */
        > :global(*) {
            flex-shrink: 0;
            min-inline-size: 0;
        }
    }

    .dialog-frame > :global(.dialog-frame__body:has(+ .dialog-frame__footer)) {
        padding-block-end: var(--space-2);
    }

    .dialog-frame__footer {
        grid-area: footer;
        padding: var(--space-3) var(--dialog-inset) var(--space-5);
    }

    @media (width < 43.75em) {
        .dialog-frame {
            --dialog-inset: var(--space-4);
        }

        .dialog-frame > :global(.dialog-frame__body:last-child),
        .dialog-frame__footer {
            padding-block-end: max(var(--space-5), env(safe-area-inset-bottom) + var(--space-2));
        }
    }

    /* Too short to pin the header and footer, so they scroll with the body as one. */
    @media (height < 30em) {
        .dialog-frame {
            --dialog-body-min: auto;
        }

        .dialog-frame > :global(.dialog-frame__body) {
            overflow: visible;
        }
    }
}
</style>
