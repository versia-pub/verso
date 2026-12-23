<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLInputAttributes } from "svelte/elements";

type Props = Omit<HTMLInputAttributes, "type" | "checked" | "onchange" | "children"> & {
    checked: boolean;
    /** Called when the viewer picks it. */
    onChange: () => void;
    /** The label text. */
    children: Snippet;
};

let { checked, onChange, children, ...rest }: Props = $props();
</script>

<label class="radio">
    <span class="radio__box">
        <input {...rest} class="radio__input" type="radio" {checked} onchange={() => onChange()} />
        <span class="radio__mark"><span class="radio__dot"></span></span>
    </span>
    {@render children()}
</label>

<style>
@layer components {
    .radio {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-block-size: var(--size-target);
        font-size: var(--text-meta);
        cursor: pointer;

        &:has(.radio__input:disabled) {
            opacity: var(--opacity-disabled);
            cursor: default;
        }
    }

    .radio__box {
        position: relative;
        display: inline-grid;
        flex: none;
    }

    .radio__input {
        --radio-fill: var(--surface);
        --radio-label: var(--text);
        box-sizing: border-box;
        inline-size: 20px;
        block-size: 20px;
        margin: 0;
        border: 2px solid var(--muted);
        border-radius: var(--radius-pill);
        appearance: none;
        background: var(--radio-fill);
        cursor: inherit;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            border-color var(--duration-fast) var(--ease-out);

        /* The clear border lets the fill and its hover reach the edge. */
        &:checked {
            --radio-fill: var(--accent);
            --radio-label: var(--on-accent);
            border-color: transparent;
        }
    }

    .radio__mark {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        color: var(--on-accent);
        opacity: 0;
        clip-path: inset(0 100% 0 0);
        pointer-events: none;
        /* The wipe resets once the fade out is over. */
        transition:
            opacity var(--duration-exit) var(--ease-out),
            clip-path 0s linear var(--duration-exit);
    }

    .radio__input:checked + .radio__mark {
        opacity: 1;
        clip-path: inset(0);
        transition:
            opacity var(--duration-fast) var(--ease-out),
            clip-path var(--duration-base) var(--ease-out);
    }

    .radio__dot {
        inline-size: 8px;
        block-size: 8px;
        border-radius: var(--radius-pill);
        background: currentColor;
    }

    @media (hover: hover) {
        .radio:hover .radio__input:not(:checked, :disabled) {
            border-color: var(--text);
        }

        .radio:hover .radio__input:not(:disabled) {
            background: color-mix(in oklab, var(--radio-fill) 92%, var(--radio-label));
        }
    }

    .radio:active .radio__input:not(:disabled) {
        background: color-mix(in oklab, var(--radio-fill) 88%, var(--radio-label));
    }

    /* Forced colors drop the fill and the dot, so the system draws the control. */
    @media (forced-colors: active) {
        .radio__input {
            appearance: auto;
        }

        .radio__mark {
            display: none;
        }
    }
}
</style>
