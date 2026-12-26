<script lang="ts">
import Check from "@lucide/svelte/icons/check";
import type { HTMLInputAttributes } from "svelte/elements";

type Props = Omit<HTMLInputAttributes, "type" | "checked"> & {
    type: "checkbox" | "radio";
    checked: boolean;
};

let { type, checked, ...rest }: Props = $props();
</script>

<span class="choice-mark">
    <input {...rest} class="choice-mark__input" {type} {checked} />
    <span class="choice-mark__mark">
        {#if type === "checkbox"}
            <Check size={14} strokeWidth={3} aria-hidden="true" />
        {:else}
            <span class="choice-mark__dot"></span>
        {/if}
    </span>
</span>

<style>
@layer components {
    .choice-mark {
        position: relative;
        display: inline-grid;
        flex: none;
    }

    .choice-mark__input {
        --choice-mark-fill: var(--surface);
        --choice-mark-label: var(--text);
        box-sizing: border-box;
        inline-size: var(--size-icon);
        block-size: var(--size-icon);
        margin: 0;
        border: var(--line-strong) solid var(--muted);
        border-radius: var(--radius-pill);
        appearance: none;
        background: var(--choice-mark-fill);
        cursor: inherit;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            border-color var(--duration-fast) var(--ease-out);

        &[type="checkbox"] {
            border-radius: var(--radius-sm);
        }

        /* The clear border lets the fill and its hover reach the edge. */
        &:checked {
            --choice-mark-fill: var(--accent);
            --choice-mark-label: var(--on-accent);
            border-color: transparent;
        }
    }

    .choice-mark__mark {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        color: var(--on-accent);
        opacity: 0;
        /* A wipe instead of a scale, which snaps the check to the pixel grid as it settles. */
        clip-path: inset(0 100% 0 0);
        pointer-events: none;
        /* The wipe resets once the fade out is over. */
        transition:
            opacity var(--duration-exit) var(--ease-out),
            clip-path 0s linear var(--duration-exit);
    }

    .choice-mark__input:checked + .choice-mark__mark {
        opacity: 1;
        clip-path: inset(0);
        transition:
            opacity var(--duration-fast) var(--ease-out),
            clip-path var(--duration-base) var(--ease-out);
    }

    .choice-mark__dot {
        inline-size: var(--space-2);
        block-size: var(--space-2);
        border-radius: var(--radius-pill);
        background: currentColor;
    }

    @media (hover: hover) {
        :global(label:hover) .choice-mark__input:not(:checked, [aria-disabled="true"]) {
            border-color: var(--text);
        }

        :global(label:hover) .choice-mark__input:not([aria-disabled="true"]) {
            background: color-mix(in oklab, var(--choice-mark-fill) 92%, var(--choice-mark-label));
        }
    }

    :global(label:active) .choice-mark__input:not([aria-disabled="true"]) {
        background: color-mix(in oklab, var(--choice-mark-fill) 88%, var(--choice-mark-label));
    }

    /* Forced colors drop the fill and the dot, so the system draws the controls. */
    @media (forced-colors: active) {
        .choice-mark__input {
            appearance: auto;
        }

        .choice-mark__mark {
            display: none;
        }
    }
}
</style>
