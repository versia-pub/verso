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
            <Check size={14} aria-hidden="true" />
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
        --edge: var(--control-border);
        box-sizing: border-box;
        inline-size: var(--size-icon);
        block-size: var(--size-icon);
        margin: 0;
        border: var(--line) solid var(--edge);
        box-shadow: var(--edge-ring);
        border-radius: var(--radius-pill);
        appearance: none;
        background: var(--choice-mark-fill);
        cursor: inherit;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            border-color var(--duration-fast) var(--ease-out),
            box-shadow var(--duration-fast) var(--ease-out);

        &[type="checkbox"] {
            border-radius: var(--radius-sm);
        }

        &:checked {
            --choice-mark-fill: var(--accent);
            --edge: var(--accent-line);
        }
    }

    /* A radio can't be invalid, so its group is. */
    .choice-mark__input:is([aria-invalid="true"], :global([role="radiogroup"][aria-invalid="true"] *)) {
        --edge: var(--danger);
    }

    .choice-mark__mark {
        --stroke: var(--stroke-icon-on);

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
        /* `:where` keeps a wrong mark's red edge on top. */
        :global(label:hover) .choice-mark__input:where(:not(:checked, [aria-disabled="true"], :disabled)) {
            --edge: var(--muted);
            background: linear-gradient(var(--hover), var(--hover)), var(--surface);
        }

        :global(label:hover) .choice-mark__input:checked:not([aria-disabled="true"], :disabled) {
            background: color-mix(in oklab, var(--choice-mark-fill) 92%, var(--on-accent));
        }
    }

    :global(label:active) .choice-mark__input:where(:not(:checked, [aria-disabled="true"], :disabled)) {
        background: linear-gradient(var(--press), var(--press)), var(--surface);
    }

    :global(label:active) .choice-mark__input:checked:not([aria-disabled="true"], :disabled) {
        background: color-mix(in oklab, var(--choice-mark-fill) 88%, var(--on-accent));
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
