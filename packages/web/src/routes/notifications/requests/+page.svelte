<script lang="ts">
import { useApp } from "../../../lib/ui/app-context.ts";
import RequestList from "../../../lib/features/notifications/request-list.svelte";

const app = useApp();

const notifications = $derived(app.notifications);
</script>

{#if notifications !== undefined && app.store !== undefined}
    {#key notifications}
        <RequestList
    {notifications}
    store={app.store}
    domain={app.instance?.domain ?? location.host}
    toast={(message) => app.toasts.show(message, "error")}
/>
    {/key}
{/if}
