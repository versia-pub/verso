<script lang="ts">
import { useApp } from "../../lib/ui/app-context.ts";
import NotificationList from "../../lib/features/notifications/notification-list.svelte";

const app = useApp();

const notifications = $derived(app.notifications);
</script>

{#if notifications !== undefined && app.store !== undefined && app.client !== undefined}
    {@const client = app.client}
    {#key notifications}
        <NotificationList
    feed={notifications.all}
    requests={notifications.requests}
    loadAccounts={(key) => client.groupedNotifications.accounts(key)}
    markerLoaded={notifications.unread.loaded}
    marker={notifications.unread.marker}
    onseen={(id) => void notifications.unread.markRead(id)}
/>
    {/key}
{/if}
