<script lang="ts">
import { useApp } from "../../../lib/ui/app-context.ts";
import RequestList from "../../../lib/features/notifications/request-list.svelte";

const app = useApp();

const notifications = $derived(app.notifications);
</script>

{#if notifications !== undefined && app.store !== undefined}
    {#key notifications}
        <RequestList {notifications} />
    {/key}
{/if}
