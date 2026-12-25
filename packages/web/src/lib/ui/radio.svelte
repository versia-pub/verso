<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLInputAttributes } from "svelte/elements";
import ChoiceMark from "./choice-mark.svelte";

type Props = Omit<HTMLInputAttributes, "type" | "checked" | "onchange" | "children"> & {
    checked: boolean;
    /** Called when the viewer picks it. */
    onChange: () => void;
    /** The label text. */
    children: Snippet;
};

let { checked, onChange, children, ...rest }: Props = $props();
</script>

<label class="radio">
    <ChoiceMark
        {...rest}
        type="radio"
        {checked}
        onchange={() => onChange()}
    />
    {@render children()}
</label>

<style>
@layer components {
    .radio {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-block-size: var(--size-target);
        font-size: var(--text-meta);
        cursor: pointer;
    }
}
</style>
