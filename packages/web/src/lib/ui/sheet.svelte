<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";

type Props = HTMLAttributes<HTMLElement> & {
    /** The heading. */
    title: string;
    /** The heading's level: 1 for a page's own sheet, 2 for a card beside it. */
    level?: 1 | 2;
    /** A softer surface with no border, for a card beside the page. */
    quiet?: boolean;
    /** Hides the heading from sight, for a page whose own content names it. */
    hideTitle?: boolean;
    /** Takes away the padding that rows running to the sheet's edges bring themselves. */
    flush?: boolean;
    children: Snippet;
};

let { title, level = 1, quiet = false, hideTitle = false, flush = false, children, ...rest }:
    Props = $props();
</script>

<section {...rest} class="sheet sheet--level-{level}" class:sheet--quiet={quiet}
    class:sheet--flush={flush}>
    <svelte:element this={level === 1 ? "h1" : "h2"}
        class="sheet__title sheet__title--level-{level}"
        class:sheet__title--hidden={hideTitle}>{title}</svelte:element>
    <div class="sheet__body">
        {@render children()}
    </div>
</section>

<style>
@layer components {
    .sheet {
        --sheet-inset: var(--space-5);

        padding: var(--space-5) var(--sheet-inset);
        border: 1px solid var(--border);
        border-radius: var(--radius-lg);
        background: var(--surface);
    }

    .sheet--level-1 {
        flex: 1 0 auto;
    }

    .sheet--level-2 {
        padding: var(--space-4) 1.125rem;
    }

    .sheet--quiet {
        border-color: transparent;
        background: var(--soft);
    }

    .sheet__title {
        margin: 0 0 var(--space-2);
        font-size: var(--text-2xl);
        font-weight: 700;
        letter-spacing: var(--tracking-heading);
    }

    .sheet__title--level-2 {
        font-size: var(--text-lg);
        font-weight: 600;
        letter-spacing: 0;
    }

    .sheet__title--hidden {
        position: absolute;
        width: 1px;
        height: 1px;
        margin: -1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
    }

    .sheet__body > :global(:first-child) {
        margin-top: 0;
    }

    .sheet__body > :global(:last-child) {
        margin-bottom: 0;
    }

    @media (width < 43.75em) {
        .sheet--level-1 {
            --sheet-inset: var(--space-4);

            padding-block: var(--space-2) var(--sheet-clearance, var(--space-4));
            border-inline: 0;
            border-radius: 0;
        }

        .sheet__title--level-1 {
            position: absolute;
            width: 1px;
            height: 1px;
            margin: -1px;
            overflow: hidden;
            clip-path: inset(50%);
            white-space: nowrap;
        }
    }

    /* After the phone rule, which sets the inset again. */
    .sheet--flush {
        --sheet-inset: 0px;
        padding-block-start: var(--space-2);
    }
}
</style>
