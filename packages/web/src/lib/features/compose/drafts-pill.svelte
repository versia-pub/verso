<script lang="ts">
import FileText from "@lucide/svelte/icons/file-text";
import Button from "../../ui/button.svelte";
import CountBadge from "../../ui/count-badge.svelte";

type Props = {
    /** How many other drafts there are. */
    count: number;
    /** Whether the drafts list is open. */
    expanded: boolean;
    /** Called to open or close the list. */
    onClick: () => void;
};

let { count, expanded, onClick }: Props = $props();

let button = $state<HTMLElement>();

/** Puts focus on the button. */
export const focus = (): void => button?.focus();
</script>

<Button
    variant="soft"
    {@attach (node) => void (button = node as HTMLElement)}
    class="drafts-pill"
    aria-label="Drafts, {count}"
    aria-expanded={expanded}
    onclick={onClick}
>
    <span class="drafts-pill__icon"><FileText size={20} aria-hidden="true" /></span>
    <span class="drafts-pill__label">Drafts</span>
    <span class="drafts-pill__separator" aria-hidden="true">·</span>
    <span class="drafts-pill__count">{count}</span>
    <CountBadge class="drafts-pill__badge" {count} />
</Button>

<style>
@layer components {
    /* Three classes beat the button's own rules. */
    :global(.button.button--soft.drafts-pill) {
        flex: none;
        gap: var(--space-1);
        white-space: nowrap;

        &[aria-expanded="true"] {
            --button-fill: var(--accent-soft);

            /* Forced colors drop the background, so the border shows the state there. */
            @media (forced-colors: active) {
                border: var(--line-strong) solid Highlight;
            }
        }
    }

    .drafts-pill__icon,
    :global(.button.drafts-pill .drafts-pill__badge) {
        display: none;
    }

    /* On phones the pill is an icon button with the count as a badge. */
    @media (width < 43.75em) {
        :global(.button.button--soft.drafts-pill) {
            --button-fill: transparent;
            --edge: transparent;

            width: var(--size-control);
            padding: 0;

            &[aria-expanded="true"] {
                --button-fill: var(--accent-strong);
            }
        }

        .drafts-pill__icon {
            display: flex;
        }

        .drafts-pill__label,
        .drafts-pill__separator,
        .drafts-pill__count {
            display: none;
        }

        /* Off the top corner of the icon, which is centred and doesn't grow with the text. */
        :global(.button.drafts-pill .drafts-pill__badge) {
            display: inline-flex;
            position: absolute;
            inset-block-start: 2px;
            inset-inline-start: calc(50% + 2px);
        }
    }
}
</style>
