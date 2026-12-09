<script lang="ts">
import { brandIcon } from "../../lib/ui/brand.ts";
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
    store={app.store}
    domain={app.instance?.domain ?? location.host}
    instanceIcon={app.instance && brandIcon(app.instance.icon)}
    actions={app.actions}
    lookup={app.lookup}
    onreply={(status) => app.composer.open({ replyTo: status })}
    toast={(message) => app.toasts.show(message, "error")}
    viewerId={app.session.currentId}
    requests={notifications.requests}
    loadAccounts={(key) => client.groupedNotifications.accounts(key)}
    markerLoaded={notifications.unread.loaded}
    marker={notifications.unread.marker}
    onseen={(id) => void notifications.unread.markRead(id)}
/>
    {/key}
{/if}
