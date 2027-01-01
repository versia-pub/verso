<script lang="ts" generics="T extends string">
import type { HTMLAttributes } from "svelte/elements";
import { settleRadios } from "./put-back.ts";

type Props = Omit<HTMLAttributes<HTMLDivElement>, "role" | "children"> & {
    /** The group's accessible name, unless `aria-labelledby` gives it. */
    label?: string;
    /** The radio group's name. */
    name: string;
    options: readonly { readonly value: T; readonly label: string }[];
    value: T;
    /** Called with the new value when the viewer picks a segment. */
    onChange: (value: T) => void;
};

let { label, name, options, value, onChange, ...rest }: Props = $props();

const pick = (input: HTMLInputElement, picked: T): void => {
    onChange(picked);
    void settleRadios(input, () => value);
};
</script>

<div {...rest} class="segmented-control" role="radiogroup" aria-label={label}>
    {#each options as option (option.value)}
        <label class="segmented-control__segment">
            <input
                class="segmented-control__input"
                type="radio"
                {name}
                value={option.value}
                checked={value === option.value}
                onchange={(event) => pick(event.currentTarget, option.value)}
            />
            {option.label}
        </label>
    {/each}
</div>

<style>
@layer components {
    .segmented-control {
        --edge: var(--control-border);
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-0);
        box-sizing: border-box;
        min-block-size: var(--size-field);
        padding: calc(var(--space-0) + var(--line) / 2);
        border: var(--line) solid var(--edge);
        border-radius: var(--radius-md);
        background: var(--surface);
        box-shadow: var(--edge-ring);

        /* Keeps the pressed areas of wrapped rows off each other. */
        @media (pointer: coarse) {
            row-gap: calc(var(--space-1) + 3 * var(--line));
        }
    }

    .segmented-control__segment {
        position: relative;
        display: flex;
        flex: 1 0 auto;
        align-items: center;
        justify-content: center;
        min-width: 4.5rem;
        /* What the field leaves inside its padding and border, so wrapped rows keep it too. */
        min-height: calc(var(--size-field) - var(--space-1) - 3 * var(--line));
        padding: 0 var(--space-3);
        border-radius: calc(var(--radius-md) - var(--space-0));
        color: var(--muted);
        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            color var(--duration-fast) var(--ease-out);

        /* Pressed over the box's padding and edge too. */
        @media (pointer: coarse) {
            &::after {
                content: "";
                position: absolute;
                inset: min(0px, calc((100% - var(--size-touch)) / 2)) 0;
            }
        }

        &:has(:checked) {
            background: var(--accent-soft);
            color: var(--text);
            box-shadow: inset 0 0 0 var(--line-box) var(--accent-line);

            /* Forced colors drop the fill and the line. */
            @media (forced-colors: active) {
                --focus-ring: CanvasText;
                background: Highlight;
                color: HighlightText;
                box-shadow: none;
                forced-color-adjust: none;
            }
        }

        &:has(:focus-visible) {
            /* Over the next segment's fill. */
            z-index: 1;
            outline: var(--focus-width) solid var(--focus-ring);
            outline-offset: var(--focus-offset);
        }

        @media (hover: hover) {
            &:not(:has(:checked)):hover {
                background: var(--hover);
                color: var(--text);
            }
        }

        &:not(:has(:checked)):active {
            background: var(--press);
            color: var(--text);
        }
    }

    /* The label draws the segment; the input only takes the click and the keys. */
    .segmented-control__input {
        position: absolute;
        inset: 0;
        margin: 0;
        opacity: 0;
        cursor: inherit;
    }
}
</style>
