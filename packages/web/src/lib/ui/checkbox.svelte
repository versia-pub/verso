<script lang="ts">
import Check from "@lucide/svelte/icons/check";
import type { Snippet } from "svelte";
import type { HTMLInputAttributes } from "svelte/elements";

type Props = Omit<HTMLInputAttributes, "type" | "checked" | "onchange" | "children"> & {
    checked: boolean;
    /** Called with the new value when the viewer toggles it. */
    onChange: (checked: boolean) => void;
    /** The label text. */
    children: Snippet;
};

let { checked, onChange, children, ...rest }: Props = $props();
</script>

<label class="checkbox">
    <span class="checkbox__box">
        <input
            {...rest}
            class="checkbox__input"
            type="checkbox"
            {checked}
            onchange={(event) => onChange(event.currentTarget.checked)}
        />
        <span class="checkbox__check"><Check size={14} strokeWidth={3} aria-hidden="true" /></span>
    </span>
    {@render children()}
</label>

<style>
@layer components {
    .checkbox {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-block-size: var(--size-target);
        font-size: var(--text-meta);
        cursor: pointer;

        &:has(.checkbox__input:disabled) {
            opacity: var(--opacity-disabled);
            cursor: default;
        }
    }

    .checkbox__box {
        position: relative;
        display: inline-grid;
        flex: none;
    }

    .checkbox__input {
        --checkbox-fill: var(--surface);
        --checkbox-label: var(--text);
        box-sizing: border-box;
        inline-size: 20px;
        block-size: 20px;
        margin: 0;
        border: 2px solid var(--muted);
        border-radius: var(--radius-xs);
        appearance: none;
        background: var(--checkbox-fill);
        cursor: inherit;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            border-color var(--duration-fast) var(--ease-out);

        /* The clear border lets the fill and its hover reach the edge. */
        &:checked {
            --checkbox-fill: var(--accent);
            --checkbox-label: var(--on-accent);
            border-color: transparent;
        }
    }

    .checkbox__check {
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

    .checkbox__input:checked + .checkbox__check {
        opacity: 1;
        clip-path: inset(0);
        transition:
            opacity var(--duration-fast) var(--ease-out),
            clip-path var(--duration-base) var(--ease-out);
    }

    @media (hover: hover) {
        .checkbox:hover .checkbox__input:not(:checked, :disabled) {
            border-color: var(--text);
        }

        .checkbox:hover .checkbox__input:not(:disabled, [aria-disabled="true"]) {
            background: color-mix(in oklab, var(--checkbox-fill) 92%, var(--checkbox-label));
        }
    }

    .checkbox:active .checkbox__input:not(:disabled, [aria-disabled="true"]) {
        background: color-mix(in oklab, var(--checkbox-fill) 88%, var(--checkbox-label));
    }
}
</style>
