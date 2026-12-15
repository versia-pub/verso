<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";

type Props = HTMLAttributes<HTMLElement> & {
    /** The heading. */
    title: string;
    /** Hides the heading from sight, for a page whose own content names it. */
    hideTitle?: boolean;
    /** Takes away the padding that rows running to the sheet's edges bring themselves. */
    flush?: boolean;
    children: Snippet;
};

let { title, hideTitle = false, flush = false, children, ...rest }: Props = $props();
</script>

<section {...rest} class="sheet" class:sheet--flush={flush}>
    <h1 class="sheet__title visually-hidden-narrow" class:visually-hidden={hideTitle}>{title}</h1>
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
        flex: 1 0 auto;
    }

    .sheet__title {
        margin: 0 0 var(--space-2);
        font-size: var(--text-2xl);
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
            --sheet-inset: var(--space-4);

            padding-block: var(--space-2) var(--sheet-clearance, var(--space-4));
            border-inline: 0;
            border-radius: 0;
        }
    }

    /* After the phone rule, which sets the inset again. */
    .sheet--flush {
        --sheet-inset: 0px;
        padding-block-start: var(--space-2);
    }
}
</style>
