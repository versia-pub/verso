<script lang="ts">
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
    <span>Drafts</span>
    <span class="drafts-pill__separator" aria-hidden="true">·</span>
    <span>{count}</span>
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
        border: 1px solid var(--border);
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

    @media (hover: hover) {
        .drafts-pill:not([aria-disabled="true"]):hover {
            filter: brightness(0.96);
        }
    }

    @media (width < 43.75em) {
        .drafts-pill {
            padding-inline: var(--space-3);
        }

        .drafts-pill__separator {
            display: none;
        }
    }
}
</style>
