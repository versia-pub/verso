<script lang="ts">
import { tick } from "svelte";
import type { HTMLInputAttributes } from "svelte/elements";

type Props = Omit<HTMLInputAttributes, "type" | "role" | "checked" | "onchange" | "children"> & {
    checked: boolean;
    /** Called with the new value when the viewer toggles it. */
    onChange: (checked: boolean) => void;
};

let { checked, onChange, ...rest }: Props = $props();

const toggle = async (input: HTMLInputElement): Promise<void> => {
    onChange(input.checked);
    // A refused change leaves `checked` as it was, so the input has to be put back.
    await tick();
    input.checked = checked;
};
</script>

<!-- It has no text of its own, so the caller names it with `aria-label` or `aria-labelledby`. -->
<label class="switch">
    <input
        {...rest}
        class="switch__input"
        type="checkbox"
        role="switch"
        {checked}
        onchange={(event) => toggle(event.currentTarget)}
    />
</label>

<style>
@layer components {
    .switch {
        display: grid;
        justify-self: start;
        place-items: center;
        min-width: var(--size-target);
        min-height: var(--size-target);
        cursor: pointer;

        &:has(:disabled) {
            cursor: default;
        }
    }

    .switch__input {
        --switch-fill: var(--surface);
        --switch-edge: var(--control-border);
        /* In px like the track, so enlarged text doesn't move the knob. */
        --switch-knob: calc(var(--size-icon-sm) * 0.75);
        --switch-gap: calc((var(--size-icon) - var(--switch-knob)) / 2);
        position: relative;
        width: var(--size-control);
        height: var(--size-icon);
        margin: 0;
        border-radius: var(--radius-pill);
        appearance: none;
        background: var(--switch-fill);
        box-shadow: inset 0 0 0 var(--line-box) var(--switch-edge);
        cursor: inherit;
        transition: background-color var(--duration-fast) var(--ease-out);

        &::after {
            content: "";
            position: absolute;
            inset-block-start: var(--switch-gap);
            inset-inline-start: var(--switch-gap);
            width: var(--switch-knob);
            height: var(--switch-knob);
            border-radius: 50%;
            background: var(--muted);
            transition:
                inset-inline-start var(--duration-fast) var(--ease-out),
                background-color var(--duration-fast) var(--ease-out);
        }

        &:checked {
            --switch-fill: var(--accent);
            --switch-edge: var(--accent-line);
        }

        &:checked::after {
            inset-inline-start: calc(100% - var(--switch-gap) - var(--switch-knob));
            background: var(--on-accent);
        }

        &:focus-visible {
            outline: var(--focus-width) solid var(--focus-ring);
            outline-offset: var(--focus-offset);
        }

        &:disabled {
            opacity: var(--opacity-disabled);
        }

        /* Forced colors drop the edge and the fills, so the switch brings system colors. */
        @media (forced-colors: active) {
            --switch-fill: Canvas;
            --switch-edge: ButtonText;
            --muted: ButtonText;
            --focus-ring: CanvasText;
            forced-color-adjust: none;

            &:checked {
                --switch-fill: Highlight;
                --switch-edge: Highlight;
                --on-accent: HighlightText;
            }

            &:disabled {
                --switch-edge: GrayText;
                --muted: GrayText;
                opacity: 1;
            }

            &:checked:disabled {
                --switch-fill: GrayText;
                --on-accent: Canvas;
            }
        }
    }

    @media (hover: hover) {
        .switch:hover .switch__input:not(:checked, :disabled, [aria-disabled="true"]) {
            --switch-edge: var(--muted);
        }

        .switch:hover .switch__input:checked:not(:disabled, [aria-disabled="true"]) {
            background: color-mix(in oklab, var(--switch-fill) 92%, var(--on-accent));
        }
    }

    .switch:active .switch__input:not(:checked, :disabled, [aria-disabled="true"]) {
        background: linear-gradient(var(--press), var(--press)), var(--switch-fill);
    }

    .switch:active .switch__input:checked:not(:disabled, [aria-disabled="true"]) {
        background: color-mix(in oklab, var(--switch-fill) 88%, var(--on-accent));
    }
}
</style>
