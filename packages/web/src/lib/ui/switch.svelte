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
        position: relative;
        width: 2.75rem;
        height: 1.625rem;
        margin: 0;
        border-radius: var(--radius-pill);
        appearance: none;
        background: var(--border);
        box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--muted) 60%, transparent);
        cursor: inherit;
        transition: background-color var(--duration-fast) var(--ease-out);

        &::after {
            content: "";
            position: absolute;
            inset-block: 3px;
            inset-inline-start: 3px;
            width: 1.25rem;
            border-radius: 50%;
            background: var(--surface);
            box-shadow: 0 0 0 1px color-mix(in srgb, var(--muted) 60%, transparent);
            transition: inset-inline-start var(--duration-fast) var(--ease-out);
        }

        &:checked {
            background: var(--accent);
        }

        &:checked::after {
            inset-inline-start: calc(100% - 3px - 1.25rem);
        }

        &:focus-visible {
            outline: 3px solid var(--focus-ring);
            outline-offset: 2px;
        }
    }
}
</style>
