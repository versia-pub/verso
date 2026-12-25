<script lang="ts">
import type { Snippet } from "svelte";

type Props = {
    /** The hint's id, for the control's `aria-describedby`. */
    id: string;
    description: string;
    /** The label. */
    children: Snippet;
};

let { id, description, children }: Props = $props();
</script>

<span class="option-text">
    <span>{@render children()}</span>
    <!-- Hidden, or it would be in the control's name too and read twice. -->
    <span class="option-text__description" {id} dir="auto" aria-hidden="true">{description}</span>
</span>

<style>
@layer components {
    .option-text {
        display: grid;
        min-inline-size: 0;
        overflow-wrap: anywhere;
        text-wrap: pretty;
    }

    .option-text__description {
        color: var(--muted);
        font-size: var(--text-sm);
        font-weight: 400;
    }
}
</style>
