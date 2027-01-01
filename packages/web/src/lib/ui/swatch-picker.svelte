<script lang="ts">
import { tick } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import { settleRadios } from "./put-back.ts";

type Props = Omit<HTMLAttributes<HTMLDivElement>, "role" | "children"> & {
    /** The group's accessible name, unless `aria-labelledby` gives it. */
    label?: string;
    /** The radio group's name. */
    name: string;
    swatches: readonly { readonly hex: string; readonly name: string }[];
    /** The chosen colour, which is the custom one when no swatch has it. */
    value: string;
    /** Called with the new colour when the viewer picks a swatch or a custom colour. */
    onChange: (hex: string) => void;
};

let { label, name, swatches, value, onChange, ...rest }: Props = $props();

const custom = $derived(!swatches.some(({ hex }) => hex === value));

const pick = (input: HTMLInputElement, hex: string): void => {
    onChange(hex);
    void settleRadios(input, () => value);
};

const pickCustom = async (input: HTMLInputElement): Promise<void> => {
    onChange(input.value);
    await tick();
    input.value = value;
};
</script>

<div
    {...rest}
    class="swatch-picker"
    role="radiogroup"
    aria-label={label}
>
    {#each swatches as swatch (swatch.hex)}
        <input
            class="swatch-picker__swatch"
            type="radio"
            {name}
            value={swatch.hex}
            aria-label={swatch.name}
            style:--swatch={swatch.hex}
            checked={value === swatch.hex}
            onchange={(event) => pick(event.currentTarget, swatch.hex)}
        />
    {/each}
    <label
        class="swatch-picker__swatch swatch-picker__swatch--custom"
        class:swatch-picker__swatch--selected={custom}
        style:--swatch={custom ? value : undefined}
    >
        <span aria-hidden="true">+</span>
        <input
            class="swatch-picker__picker"
            type="color"
            aria-label={custom ? `Custom colour, ${value}, selected` : "Custom colour"}
            {value}
            onchange={(event) => pickCustom(event.currentTarget)}
        />
    </label>
</div>

<style>
@layer components {
    /* The swatches keep their size, with press areas that meet, and wrap onto more rows. */
    .swatch-picker {
        display: grid;
        grid-template-columns: repeat(auto-fill, var(--size-control));
        gap: var(--space-2);
    }

    .swatch-picker__swatch {
        position: relative;
        display: flex;
        align-items: center;
        justify-content: center;
        box-sizing: border-box;
        width: 100%;
        aspect-ratio: 1;
        /* An enlarged "+" would stretch the circle. */
        min-height: 0;
        margin: 0;
        border: var(--line-strong) solid var(--surface);
        border-radius: 50%;
        appearance: none;
        background: var(--swatch);
        box-shadow: 0 0 0 var(--line-box) var(--border);
        color: var(--muted);
        cursor: pointer;
        transition:
            box-shadow var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        /* A 44px press area, out to the middle of the gap. */
        &::after {
            content: "";
            position: absolute;
            inset: calc(-1 * var(--space-1) - var(--line-strong));
            border-radius: inherit;
        }

        &:checked,
        &.swatch-picker__swatch--selected {
            box-shadow: 0 0 0 var(--line-strong) var(--text);
        }

        @media (hover: hover) {
            &:not(:checked, .swatch-picker__swatch--selected):hover {
                box-shadow: 0 0 0 var(--line-strong) var(--muted);
            }
        }

        &:focus-visible,
        &:has(:focus-visible) {
            outline: var(--focus-width) solid var(--focus-ring);
            outline-offset: var(--focus-offset);
        }

        &:active {
            scale: var(--scale-press);
        }

        /* Forced colors drop the colors and the rings. */
        @media (forced-colors: active) {
            --surface: Canvas;
            --soft: Canvas;
            --text: CanvasText;
            --border: GrayText;
            --muted: GrayText;
            --focus-ring: Highlight;
            color: CanvasText;
            forced-color-adjust: none;
        }
    }

    .swatch-picker__swatch--custom {
        border-style: dashed;
        border-color: var(--border);
        background: var(--swatch, var(--soft));

        /* The chosen colour is the accent. */
        &.swatch-picker__swatch--selected {
            color: var(--on-accent);
        }
    }

    .swatch-picker__picker {
        position: absolute;
        /* Over the label's press area, so a click on the swatch lands on the input. */
        z-index: 1;
        inset: 0;
        width: 100%;
        height: 100%;
        margin: 0;
        padding: 0;
        opacity: 0;
        cursor: pointer;
    }
}
</style>
