<!--
@component
The title, scrolling body and footer inside a `Modal`, whose `style` may set `--dialog-body-min`,
the body's least height before the title scrolls with it, and `--dialog-gap`, between its children.
-->
<script lang="ts">
import type { Snippet } from "svelte";
import ScrollFade from "./scroll-fade.svelte";

type Props = {
    /** The title gets `{id}-title` and the intro `{id}-intro`, for the dialog to point at. */
    id: string;
    title?: string;
    /** In place of the title's `h2`. What it draws takes `{id}-title` itself. */
    heading?: Snippet;
    intro?: string;
    /** Names the body and lets the keyboard scroll it. For a body with nothing to focus. */
    bodyLabel?: string;
    /** Beside the title. */
    actions?: Snippet;
    /** Between the header and the body. The dialog's own `grid-template` gives it a `picture` area. */
    picture?: Snippet;
    children: Snippet;
    footer?: Snippet;
};

let { id, title, heading, intro, bodyLabel, actions, picture, children, footer }: Props = $props();
</script>

<div class="dialog-frame">
    <header class="dialog-frame__header">
        <div class="dialog-frame__heading">
            {#if heading === undefined}
                <h2 class="title dialog-frame__title" id="{id}-title">{title}</h2>
            {:else}
                {@render heading()}
            {/if}
            {@render actions?.()}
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
        grid-template: "header" auto "body" 1fr "footer" auto / minmax(0, 1fr);
        /* The body scrolls. All of it does when large text leaves the body less than its minimum. */
        min-block-size: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
    }

    .dialog-frame__header {
        grid-area: header;
        padding: var(--space-4) var(--dialog-inset) var(--space-2);
    }

    .dialog-frame__heading {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        gap: var(--space-3);
    }

    /* Actions move to their own line only when a word of the title would break. */
    .dialog-frame__title {
        flex: 1 1 min-content;
        min-inline-size: 0;
        max-inline-size: 100%;
        overflow-wrap: break-word;
    }

    .dialog-frame__intro {
        margin: var(--space-1) 0 0;
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .dialog-frame > :global(.dialog-frame__body) {
        grid-area: body;
        display: flex;
        flex-direction: column;
        gap: var(--dialog-gap, 0);
        min-block-size: var(--dialog-body-min, 10rem);
        padding: var(--space-1) var(--dialog-inset) var(--space-4);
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
        padding: var(--space-3) var(--dialog-inset) var(--space-4);
    }

    @media (width < 43.75em) {
        .dialog-frame {
            --dialog-inset: var(--space-4);
        }

        .dialog-frame > :global(.dialog-frame__body:last-child),
        .dialog-frame__footer {
            padding-block-end: calc(var(--space-4) + env(safe-area-inset-bottom));
        }
    }

    /* Too short to pin the header and footer, so they scroll with the body as one. */
    @media (height < 30em) {
        .dialog-frame > :global(.dialog-frame__body) {
            min-block-size: auto;
            overflow: visible;
        }
    }
}
</style>
