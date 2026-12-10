<script lang="ts">
import { useApp } from "../../../lib/ui/app-context.ts";
import { EMPTY_MENTIONS } from "../../../lib/features/notifications/empty.ts";
import NotificationList from "../../../lib/features/notifications/notification-list.svelte";

const app = useApp();

const notifications = $derived(app.notifications);
</script>

{#if notifications !== undefined && app.store !== undefined && app.client !== undefined}
    {@const client = app.client}
    {#key notifications}
        <NotificationList
    feed={notifications.mentions}
    empty={EMPTY_MENTIONS}
    requests={notifications.requests}
    loadAccounts={(key) => client.groupedNotifications.accounts(key)}
    markerLoaded={notifications.unread.loaded}
    marker={notifications.unread.marker}
/>
    {/key}
{/if}
