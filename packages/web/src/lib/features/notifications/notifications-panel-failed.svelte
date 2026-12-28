<!--
@component
Stands in for the notifications panel when its code didn't load.
-->
<script lang="ts">
import ErrorState from "../../ui/error-state.svelte";
</script>

<div class="notifications-panel-failed">
    <ErrorState
        message="Couldn't load notifications."
        action="Reload"
        onretry={() => location.reload()}
    />
</div>

<style>
@layer components {
    /* The panel's own box, whose styles come with its code. */
    .notifications-panel-failed {
        --edge: var(--border);

        display: flex;
        flex-direction: column;
        height: calc(100dvh - 2 * var(--space-5));
        border: var(--line) solid var(--edge);
        box-shadow: var(--edge-ring);
        border-radius: var(--radius-lg);
        background: var(--surface);
    }
}
</style>
