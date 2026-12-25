<script lang="ts">
import Minus from "@lucide/svelte/icons/minus";
import Plus from "@lucide/svelte/icons/plus";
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
const commit = (input: HTMLInputElement): void => {
    const next = parseEntry(input.value, range, value);

    input.value = String(next);
    change(next);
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
        <Minus size={20} aria-hidden="true" />
    </button>
    <span class="number-stepper__field">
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
    </span>
    <button
        type="button"
        class="number-stepper__button"
        aria-label={increaseLabel}
        disabled={value >= max}
        onclick={() => change(stepBy(value, 1, range))}
    >
        <Plus size={20} aria-hidden="true" />
    </button>
</div>

<style>
@layer components {
    /* One shape: the buttons fill its ends, and the dividers are the fields' own borders. */
    .number-stepper {
        display: inline-flex;
        align-items: stretch;
        block-size: var(--size-target);
        max-inline-size: 100%;
        overflow: hidden;
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
        background: var(--surface);

        &:has(.number-stepper__input:focus-visible) {
            outline: var(--focus-width) solid var(--focus-ring);
            outline-offset: 2px;
        }
    }

    .number-stepper__button {
        display: grid;
        flex: none;
        place-items: center;
        aspect-ratio: 1;
        padding: 0;
        border: 0;
        background: transparent;
        color: var(--text);
        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        /* The outer corners follow the container's, so it doesn't cut the focus ring. */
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
            cursor: default;
        }

        /* Inside the edge, where the container's overflow doesn't clip it. */
        &:focus-visible {
            outline: var(--focus-width) solid var(--focus-ring);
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
        display: flex;
        align-items: center;
        justify-content: center;
        gap: var(--space-1);
        min-inline-size: 0;
        box-sizing: content-box;
        inline-size: calc((var(--digits) + var(--unit-chars) + 1) * 1ch);
        padding-inline: var(--space-3);
        border-inline: 1px solid var(--border);
        font-weight: 600;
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
        font: inherit;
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
        font-weight: 400;
    }
}
</style>
