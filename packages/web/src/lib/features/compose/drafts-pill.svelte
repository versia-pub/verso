<script lang="ts">
import FileText from "@lucide/svelte/icons/file-text";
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

let button = $state<HTMLButtonElement>();

/** Puts focus on the button. */
export const focus = (): void => button?.focus();
</script>

<button
    bind:this={button}
    type="button"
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
</button>

<style>
@layer components {
    .drafts-pill {
        display: inline-flex;
        flex: none;
        align-items: center;
        gap: var(--space-1);
        min-height: var(--size-target);
        padding-inline: var(--space-4);
        border: 1px solid transparent;
        border-radius: var(--radius-pill);
        background: var(--soft);
        color: var(--text);
        font-weight: 600;
        white-space: nowrap;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:active {
            scale: var(--scale-press);
        }

        &[aria-expanded="true"] {
            background: var(--accent-soft);

            /* Forced colors drop the background, so the border shows the state there. */
            @media (forced-colors: active) {
                border-color: Highlight;
            }

            &:active {
                background: var(--accent-strong);
            }
        }
    }

    @media (hover: hover) and (width >= 43.75em) {
        .drafts-pill:not([aria-expanded="true"]):hover {
            background: color-mix(in oklab, var(--soft) 92%, var(--text));
        }
    }

    @media (hover: hover) and (width < 43.75em) {
        .drafts-pill:not([aria-expanded="true"]):hover {
            background: var(--hover);
        }
    }

    .drafts-pill__icon,
    .drafts-pill :global(.drafts-pill__badge) {
        display: none;
    }

    /* On phones the pill is an icon button with the count as a badge. */
    @media (width < 43.75em) {
        .drafts-pill {
            position: relative;
            justify-content: center;
            width: var(--size-target);
            padding: 0;
            border-color: transparent;
            border-radius: var(--radius-md);
            background: transparent;

            &:not([aria-expanded="true"]):active {
                background: var(--press);
            }

            &[aria-expanded="true"] {
                background: var(--accent-soft);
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

        /* Off the top corner of the icon, which is centred in the button. */
        .drafts-pill :global(.drafts-pill__badge) {
            display: inline-flex;
            position: absolute;
            inset-block-start: 2px;
            inset-inline-start: calc(50% + 0.4375rem);
        }
    }
}
</style>
