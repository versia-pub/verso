<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";

type Props = HTMLAttributes<HTMLElement> & {
    /** The heading, which is also the tab's title unless `tabTitle` is given. */
    title: string;
    /** The tab's title, when it says more than the heading. */
    tabTitle?: string;
    /** Hides the heading from sight, for a page whose own content names it. */
    hideTitle?: boolean;
    /** Takes away the padding that rows running to the sheet's edges bring themselves. */
    flush?: boolean;
    children: Snippet;
};

let {
    title,
    tabTitle = title,
    hideTitle = false,
    flush = false,
    children,
    class: className,
    ...rest
}: Props = $props();
</script>

<svelte:head>
    <title>{tabTitle} - Verso</title>
</svelte:head>

<section {...rest} class={["sheet", flush && "sheet--flush", className]}>
    <h1 class="sheet__title visually-hidden-narrow" class:visually-hidden={hideTitle}>{title}</h1>
    <div class="sheet__body">
        {@render children()}
    </div>
</section>

<style>
@layer components {
    .sheet {
        --edge: var(--border);

        padding: var(--space-5);
        border: var(--line) solid var(--edge);
        box-shadow: var(--edge-ring);
        border-radius: var(--radius-lg);
        background: var(--surface);
        flex: 1 0 auto;
    }

    .sheet__title {
        margin: 0 0 var(--space-2);
        font-size: var(--text-xl);
        font-weight: 700;
        letter-spacing: var(--tracking-heading);
    }

    .sheet__body > :global(:first-child) {
        margin-top: 0;
    }

    .sheet__body > :global(:last-child) {
        margin-bottom: 0;
    }

    @media (width < 43.75em) {
        .sheet {
            padding: var(--space-2) var(--space-4) var(--sheet-clearance, var(--space-4));
            border-inline: 0;
            border-radius: 0;
        }
    }

    /* After the phone rule, which sets the padding again.
       Columns, so an empty list can fill the height that's left. */
    .sheet--flush {
        display: flex;
        flex-direction: column;
        padding-block-start: var(--sheet-top, var(--space-2));
        padding-inline: 0;

        .sheet__body {
            display: flex;
            flex: 1 0 auto;
            flex-direction: column;
        }
    }
}
</style>
