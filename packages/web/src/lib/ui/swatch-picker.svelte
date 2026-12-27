<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";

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
            onchange={() => onChange(swatch.hex)}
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
            onchange={(event) => onChange(event.currentTarget.value)}
        />
    </label>
</div>

<style>
@layer components {
    /* The swatches keep the target size and wrap onto more rows. */
    .swatch-picker {
        display: grid;
        grid-template-columns: repeat(auto-fill, var(--size-target));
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
