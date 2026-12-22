<script lang="ts">
import FileText from "@lucide/svelte/icons/file-text";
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
</button>

<style>
@layer components {
    .drafts-pill {
        --drafts-badge-size: 1.125rem;
        --drafts-badge-top: var(--space-1);
        --drafts-badge-end: var(--space-1);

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

    .drafts-pill__icon {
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
        .drafts-pill__separator {
            display: none;
        }

        .drafts-pill__count {
            position: absolute;
            inset-block-start: var(--drafts-badge-top);
            inset-inline-end: var(--drafts-badge-end);
            min-width: var(--drafts-badge-size);
            padding-inline: var(--space-1);
            border-radius: var(--radius-pill);
            background: var(--text);
            color: var(--bg);
            font-size: var(--text-xs);
            line-height: var(--drafts-badge-size);
            text-align: center;
        }
    }
}
</style>
