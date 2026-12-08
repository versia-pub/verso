<script lang="ts">
import FileText from "@lucide/svelte/icons/file-text";
type Props = {
    /** How many other drafts there are. */
    count: number;
    /** Whether the drafts list is open. */
    expanded: boolean;
    /** Whether it can be opened. */
    disabled?: boolean;
    /** Called to open or close the list. */
    onClick: () => void;
};

let { count, expanded, disabled = false, onClick }: Props = $props();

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
    aria-disabled={disabled}
    onclick={() => {
        if (!disabled) onClick();
    }}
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
        cursor: pointer;
        transition:
            filter var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:not([aria-disabled="true"]):active {
            scale: var(--scale-press);
        }

        &[aria-expanded="true"] {
            background: var(--accent-soft);

            /* Forced colors drop the background, so the border shows the state there. */
            @media (forced-colors: active) {
                border-color: Highlight;
            }
        }

        &[aria-disabled="true"] {
            opacity: var(--opacity-disabled);
            cursor: default;
        }
    }

    @media (hover: hover) and (width >= 43.75em) {
        .drafts-pill:not([aria-disabled="true"]):hover {
            filter: brightness(0.96);
        }
    }

    @media (hover: hover) and (width < 43.75em) {
        .drafts-pill:not([aria-disabled="true"], [aria-expanded="true"]):hover {
            background: var(--soft);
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
            font-variant-numeric: tabular-nums;
            line-height: var(--drafts-badge-size);
            text-align: center;
        }
    }
}
</style>
