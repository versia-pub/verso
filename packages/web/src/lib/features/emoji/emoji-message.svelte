<script lang="ts">
import Button from "../../ui/button.svelte";
import type { PickerState } from "./picker-state.svelte.ts";

type Props = {
    picker: PickerState;
    /** Called to try the load again. */
    onRetry: () => void;
};

let { picker, onRetry }: Props = $props();
</script>

{#if picker.failed}
    <div class="emoji-message">
    <p role="alert">Couldn't load emoji.</p>
    <Button variant="soft" onclick={onRetry}>Retry</Button>
</div>
{:else if picker.loading}
    <p class="emoji-message">Loading emoji…</p>
{:else if picker.empty}
    <p class="emoji-message">No emoji match “{picker.query.trim()}”.</p>
{/if}

<style>
@layer components {
    .emoji-message {
        position: absolute;
        inset: 0;
        display: grid;
        align-content: center;
        justify-items: center;
        gap: var(--space-3);
        margin: 0;
        padding: var(--space-4);
        color: var(--muted);
        text-align: center;
    }
}
</style>
