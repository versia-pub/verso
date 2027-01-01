<!--
@component
Stands in for the notifications panel when its code didn't load.
-->
<script lang="ts">
import ErrorState from "../../ui/error-state.svelte";
import Panel from "../../ui/panel.svelte";
</script>

<Panel class="notifications-panel-failed">
    {#snippet bar()}
        <h2 class="title">Notifications</h2>
    {/snippet}

    <ErrorState
        message="Couldn’t load notifications."
        action="Reload"
        onretry={() => location.reload()}
    />
</Panel>

<style>
@layer components {
    /* The same as in `notifications-panel.svelte`, whose styles load with its code. */
    :global(.notifications-panel-failed) {
        --post-inset: var(--space-4);

        height: calc(100dvh - 2 * var(--space-5));
    }
}
</style>
