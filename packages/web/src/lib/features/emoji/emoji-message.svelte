<script lang="ts">
import ErrorState from "../../ui/error-state.svelte";
import type { PickerState } from "./picker-state.svelte.ts";

type Props = {
    picker: PickerState;
    /** Called to try the load again. */
    onRetry: () => void;
};

let { picker, onRetry }: Props = $props();
</script>

{#if picker.failed}
    <div class="emoji-failed">
    <ErrorState message="Couldn't load emoji." onretry={onRetry} />
</div>
{:else if picker.loading || picker.empty}
    <p class="emoji-message">{picker.status}</p>
{/if}

<style>
@layer components {
    /* A column, so the error state sits in the middle of the area. */
    .emoji-failed {
        position: absolute;
        inset: 0;
        display: flex;
        flex-direction: column;
        overflow-y: auto;
    }

    .emoji-message {
        position: absolute;
        inset: 0;
        display: grid;
        align-content: center;
        justify-items: center;
        margin: 0;
        padding: var(--space-4);
        color: var(--muted);
        text-align: center;
    }
}
</style>
