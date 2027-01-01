<!--
@component
A page's panel: the tab's title, the h1 and the bar that shows them.
-->
<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import BackButton from "./back-button.svelte";
import Panel from "./panel.svelte";

type Props = HTMLAttributes<HTMLElement> & {
    /** The h1, which is also the tab's title unless `tabTitle` is given. */
    title: string;
    /** The tab's title, when it says more than the heading. */
    tabTitle?: string;
    /** What the bar says in place of the heading, which is then only for assistive technology. */
    barTitle?: string;
    /** A Back link before the title. With `history` it goes back in the history when it can. */
    back?: { href: string; label: string; history?: boolean };
    /** Controls at the end of the bar. */
    tools?: Snippet;
    /** Stands in place of Back, the title and the tools, and hides the h1 from sight. */
    bar?: Snippet;
    /** Keeps the bar on phones, where the top bar stands in for it otherwise. */
    phoneBar?: boolean;
    children: Snippet;
};

let {
    title,
    tabTitle = title,
    barTitle,
    back,
    tools,
    bar: ownBar,
    phoneBar = false,
    children,
    class: className,
    ...rest
}: Props = $props();
</script>

<svelte:head>
    <title>{tabTitle} - Verso</title>
</svelte:head>

{#snippet bar()}
    {#if ownBar}
        <h1 class="visually-hidden">{title}</h1>
        {@render ownBar()}
    {:else}
        {#if back}
            <BackButton {...back} class="page-panel__back" size={20} />
        {/if}
        {#if barTitle === undefined}
            <h1
    class={["page-panel__title title truncate", !phoneBar && "visually-hidden-narrow"]}
    dir="auto"
>
                {title}
            </h1>
        {:else}
            <h1 class="visually-hidden">{title}</h1>
            <p class="page-panel__title title truncate" dir="auto" aria-hidden="true">{barTitle}</p>
        {/if}
        {#if tools}
            <div class="page-panel__tools">
                {@render tools()}
            </div>
        {/if}
    {/if}
{/snippet}

<Panel
    {...rest}
    class={["page-panel", phoneBar && "page-panel--phone-bar", className]}
    {bar}
>
    <div class="page-panel__body">
        {@render children()}
    </div>
</Panel>

<style>
@layer components {
    :global(.page-panel) {
        flex: 1 0 auto;
    }

    .page-panel__title {
        min-width: 0;
    }

    :global(.page-panel__back) {
        margin-inline-start: calc(-1 * var(--space-2));
    }

    .page-panel__tools {
        display: flex;
        flex: none;
        align-items: center;
        margin-inline-start: auto;
    }

    /* A column, so an empty state can fill the height that's left. */
    .page-panel__body {
        display: flex;
        flex: 1 0 auto;
        flex-direction: column;
        padding-block-end: var(--space-5);
    }

    .page-panel__body > :global(:first-child) {
        margin-top: 0;
    }

    .page-panel__body > :global(:last-child) {
        margin-bottom: 0;
    }

    @media (width >= 43.75em) {
        :global(.page-panel > .panel__bar) {
            position: sticky;
            top: 0;
            z-index: 3;
            background: var(--surface);
        }

        /* Keeps a focused element and its ring clear of the bar. */
        :global(:root:has(.page-panel)) {
            --ring-room: calc(var(--focus-width) + var(--focus-offset));
        }

        /* Not with a menu open: it lies over the bar, and focus in it would scroll the page. */
        :global(:root:has(.page-panel):not(:has([popover="auto"]:popover-open))) {
            scroll-padding-block-start: calc(var(--size-bar) + var(--ring-room));
        }

        /* A bar sits in that padding, so focus would scroll the page to clear it. Its menus scroll
           by themselves. */
        :global(:root:has(.page-panel) .panel__bar :not(:where([popover], [popover] *))) {
            scroll-margin-block-start: calc(-1 * (var(--size-bar) + var(--ring-room)));
        }

        .page-panel__body {
            --incoming-top: calc(var(--size-bar) + var(--space-4));
        }
    }

    @media (width < 43.75em) {
        /* `section` outranks the panel's own rules, whichever stylesheet loads last. */
        :global(section.panel.page-panel) {
            border-inline: 0;
            border-radius: 0;
        }

        .page-panel__body {
            padding-block-end: var(--sheet-clearance, var(--space-4));
        }

        /* No box, so the h1 is still read and nothing else of the bar is there. */
        :global(.page-panel:not(.page-panel--phone-bar) > .panel__bar) {
            display: contents;
        }

        :global(.page-panel:not(.page-panel--phone-bar) > .panel__bar > :not(h1)) {
            display: none;
        }
    }
}
</style>
