<script lang="ts">
import type { HTMLInputAttributes } from "svelte/elements";

type Props = Omit<HTMLInputAttributes, "type" | "role" | "checked" | "onchange" | "children"> & {
    checked: boolean;
    /** Called with the new value when the viewer toggles it. */
    onChange: (checked: boolean) => void;
};

let { checked, onChange, ...rest }: Props = $props();
</script>

<!-- It has no text of its own, so the caller names it with `aria-label` or `aria-labelledby`. -->
<label class="switch">
    <input
        {...rest}
        class="switch__input"
        type="checkbox"
        role="switch"
        {checked}
        onchange={(event) => onChange(event.currentTarget.checked)}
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
    }

    .switch__input {
        --switch-fill: var(--surface);
        --switch-edge: var(--control-border);
        --switch-label: var(--text);
        position: relative;
        width: 2.75rem;
        height: 1.625rem;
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
            inset-block: 3px;
            inset-inline-start: 3px;
            width: 1.25rem;
            border-radius: 50%;
            background: var(--muted);
            scale: 0.8;
            transition:
                inset-inline-start var(--duration-fast) var(--ease-out),
                scale var(--duration-fast) var(--ease-out),
                background-color var(--duration-fast) var(--ease-out);
        }

        &:checked {
            --switch-fill: var(--accent);
            --switch-edge: var(--accent-line);
            --switch-label: var(--on-accent);
        }

        &:checked::after {
            inset-inline-start: calc(100% - 3px - 1.25rem);
            background: var(--on-accent);
            scale: 1;
        }

        &:focus-visible {
            outline: var(--focus-width) solid var(--focus-ring);
            outline-offset: var(--focus-offset);
        }
    }

    @media (hover: hover) {
        .switch:hover .switch__input:not(:disabled, [aria-disabled="true"]) {
            background: color-mix(in oklab, var(--switch-fill) 92%, var(--switch-label));
        }
    }

    .switch:active .switch__input:not(:disabled, [aria-disabled="true"]) {
        background: color-mix(in oklab, var(--switch-fill) 88%, var(--switch-label));
    }
}
</style>
