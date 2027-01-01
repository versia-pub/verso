<script lang="ts">
import Minus from "@lucide/svelte/icons/minus";
import Plus from "@lucide/svelte/icons/plus";
import { tick } from "svelte";
import type { HTMLInputAttributes } from "svelte/elements";
import { parseEntry, stepBy } from "./number-stepper.ts";

type Props =
    & Omit<
        HTMLInputAttributes,
        "type" | "value" | "min" | "max" | "step" | "onchange" | "children" | "inputmode"
    >
    & {
        value: number;
        min: number;
        max: number;
        step?: number;
        /** Called with the new value, which is within the range and on a step. */
        onChange: (value: number) => void;
        /** Shown after the number. */
        unit?: string;
        /** The accessible names of the buttons. */
        decreaseLabel?: string;
        increaseLabel?: string;
    };

let {
    value,
    min,
    max,
    step = 1,
    onChange,
    unit,
    decreaseLabel = "Decrease",
    increaseLabel = "Increase",
    ...rest
}: Props = $props();

const range = $derived({ min, max, step });

const change = (next: number): void => {
    if (next !== value) onChange(next);
};

// The typed text is read on change, so a half-typed number isn't applied; a rejected entry is put back.
const commit = async (input: HTMLInputElement): Promise<void> => {
    const next = parseEntry(input.value, range, value);

    input.value = String(next);
    change(next);

    await tick();
    input.value = String(value);
};
</script>

<div
    class="number-stepper"
    style:--digits={String(Math.max(Math.abs(min), Math.abs(max))).length}
    style:--unit-chars={unit?.length ?? 0}
>
    <button
        type="button"
        class="number-stepper__button"
        aria-label={decreaseLabel}
        disabled={value <= min}
        onclick={() => change(stepBy(value, -1, range))}
    >
        <Minus size={16} aria-hidden="true" />
    </button>
    <!-- Focuses the number wherever it's pressed. `aria-labelledby` names it. -->
    <label class="number-stepper__field">
        <input
            {...rest}
            class="number-stepper__input"
            type="number"
            inputmode="numeric"
            {min}
            {max}
            {step}
            {value}
            onchange={(event) => commit(event.currentTarget)}
        />
        {#if unit !== undefined}
            <span class="number-stepper__unit" aria-hidden="true">{unit}</span>
        {/if}
    </label>
    <button
        type="button"
        class="number-stepper__button"
        aria-label={increaseLabel}
        disabled={value >= max}
        onclick={() => change(stepBy(value, 1, range))}
    >
        <Plus size={16} aria-hidden="true" />
    </button>
</div>

<style>
@layer components {
    /* One shape: the buttons fill its ends. */
    .number-stepper {
        --edge: var(--control-border);

        display: inline-flex;
        align-items: stretch;
        min-block-size: var(--size-field);
        max-inline-size: 100%;
        overflow-x: clip;
        border: var(--line) solid var(--edge);
        box-shadow: var(--edge-ring);
        border-radius: var(--radius-md);
        background: var(--surface);

        @media (hover: hover) {
            &:hover {
                --edge: var(--muted);
            }
        }

        &:has([aria-invalid="true"]) {
            --edge: var(--danger);
        }

        &:has(.number-stepper__input:focus-visible) {
            outline: var(--focus-width) solid var(--focus-ring);
            outline-offset: var(--focus-offset);
        }
    }

    .number-stepper__button {
        position: relative;
        display: grid;
        flex: none;
        place-items: center;
        /* With the outer edge, as wide as the field is high. */
        inline-size: calc(var(--size-field) - var(--line));
        color: var(--text);
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        /* A finger's target is the full size. */
        @media (pointer: coarse) {
            inline-size: var(--size-touch);
        }

        /* The outer corners follow the container's, which clips only sideways. */
        &:first-child {
            border-start-start-radius: inherit;
            border-end-start-radius: inherit;
        }

        &:last-child {
            border-start-end-radius: inherit;
            border-end-end-radius: inherit;
        }

        &:disabled {
            color: var(--muted);
        }

        /* Inside the edge, like the field's own line. */
        &:focus-visible {
            outline-offset: calc(-1 * var(--focus-width));
        }

        @media (hover: hover) {
            &:not(:disabled):hover {
                background: var(--hover);
            }
        }

        &:not(:disabled):active {
            background: var(--press);
            scale: var(--scale-press);
        }
    }

    /* Wide enough for the largest number and the unit, so the buttons don't move as it changes. */
    .number-stepper__field {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: var(--space-1);
        min-inline-size: 0;
        box-sizing: content-box;
        inline-size: calc((var(--digits) + var(--unit-chars) + 1) * 1ch);
        padding-inline: var(--space-3);
        border-inline: var(--line) solid var(--border);
        cursor: text;
    }

    /* Pressed over the container's edge too. */
    .number-stepper__button::after,
    .number-stepper__field::after {
        content: "";
        position: absolute;
        inset: calc(-1 * var(--line)) 0;
    }

    /* A width in `ch`, since `field-sizing` isn't in Firefox: the number and unit centre as a pair. */
    .number-stepper__input {
        flex: none;
        inline-size: calc(var(--digits) * 1ch);
        margin: 0;
        padding: 0;
        border: 0;
        appearance: textfield;
        background: transparent;
        color: var(--text);
        text-align: end;

        &:focus {
            outline: none;
        }

        &::-webkit-inner-spin-button,
        &::-webkit-outer-spin-button {
            margin: 0;
            appearance: none;
        }
    }

    .number-stepper__unit {
        color: var(--muted);
    }
}
</style>
