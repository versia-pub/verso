<script lang="ts" generics="T extends string">
import type { HTMLAttributes } from "svelte/elements";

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
                onchange={() => onChange(option.value)}
            />
            {option.label}
        </label>
    {/each}
</div>

<style>
@layer components {
    .segmented-control {
        display: flex;
        padding: var(--space-1);
        border-radius: var(--radius-md);
        background: var(--soft);
    }

    .segmented-control__segment {
        position: relative;
        display: flex;
        flex: 1 0 auto;
        align-items: center;
        justify-content: center;
        min-width: 4.5rem;
        min-height: calc(var(--size-target) - var(--space-2));
        padding: 0 var(--space-3);
        border-radius: calc(var(--radius-md) - var(--space-1));
        color: var(--muted);
        font-weight: 600;
        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            color var(--duration-fast) var(--ease-out);

        &:has(:checked) {
            background: var(--surface);
            color: var(--text);
            box-shadow: 0 0 0 1px var(--border);
        }

        &:has(:focus-visible) {
            outline: var(--focus-width) solid var(--focus-ring);
            outline-offset: 2px;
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

    @media (width < 43.75em) {
        .segmented-control {
            display: grid;
            grid-auto-flow: column;
        }
    }
}
</style>
