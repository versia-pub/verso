<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLInputAttributes } from "svelte/elements";
import ChoiceMark from "./choice-mark.svelte";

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
    <ChoiceMark
        {...rest}
        type="checkbox"
        {checked}
        onchange={(event) => onChange(event.currentTarget.checked)}
    />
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
    }
}
</style>
