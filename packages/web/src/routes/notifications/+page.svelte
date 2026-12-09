<script lang="ts">
import { brandIcon } from "../../lib/ui/brand.ts";
import { useApp } from "../../lib/ui/app-context.ts";
import NotificationList from "../../lib/features/notifications/notification-list.svelte";
import Sheet from "../../lib/ui/sheet.svelte";

const app = useApp();

const notifications = $derived(app.notifications);
</script>

<svelte:head>
    <title>Notifications - Verso</title>
</svelte:head>

<Sheet title="Notifications" aria-busy={app.session.loading}>
    {#if !app.session.loading && !app.session.signedIn}
        <p>Log in to see your notifications.</p>
    {:else if notifications === undefined || app.store === undefined || app.client === undefined}
        <p>Loading notifications…</p>
    {:else}
        {@const client = app.client}
        {#key notifications}
            <NotificationList
                feed={notifications.all}
                store={app.store}
                domain={app.instance?.domain ?? location.host}
                instanceIcon={app.instance && brandIcon(app.instance.icon)}
                actions={app.actions}
                onreply={(status) => app.composer.open({ replyTo: status })}
                toast={(message) => app.toasts.show(message, "error")}
                viewerId={app.session.currentId}
                requests={notifications.requests}
                loadAccounts={(key) => client.groupedNotifications.accounts(key)}
                markerLoaded={notifications.unread.loaded}
                marker={notifications.unread.marker}
            />
        {/key}
    {/if}
</Sheet>
