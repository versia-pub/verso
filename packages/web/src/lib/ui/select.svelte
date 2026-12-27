<script lang="ts">
import ChevronDown from "@lucide/svelte/icons/chevron-down";
import type { Snippet } from "svelte";
import type { HTMLSelectAttributes } from "svelte/elements";

type Props = Omit<HTMLSelectAttributes, "class" | "multiple" | "size" | "children"> & {
    /** The options. */
    children: Snippet;
};

let { children, ...rest }: Props = $props();
</script>

<span class="select">
    <select {...rest} class="input select__field">
        {@render children()}
    </select>
    <span class="select__chevron"><ChevronDown size={16} aria-hidden="true" /></span>
</span>

<style>
@layer components {
    .select {
        position: relative;
        display: grid;
        grid-template-columns: minmax(0, 1fr);
    }

    .select__field {
        padding-inline-end: calc(2 * var(--space-3) + 16px);
        appearance: none;
        text-overflow: ellipsis;

        &:not(:disabled) {
            cursor: pointer;
        }
    }

    .select__chevron {
        position: absolute;
        inset-block: 0;
        inset-inline-end: var(--space-3);
        display: flex;
        align-items: center;
        color: var(--muted);
        pointer-events: none;
    }

    .select__field:disabled + .select__chevron {
        opacity: var(--opacity-disabled);
    }
}
</style>
