<script lang="ts">
import { usePageRefresh } from "../../../lib/app/page-refresh.svelte.ts";
import NotificationList from "../../../lib/features/notifications/notification-list.svelte";
import { useApp } from "../../../lib/ui/app-context.ts";

const app = useApp();

usePageRefresh(() => {
    const feed = app.notifications?.mentions;

    return feed && (() => feed.refresh());
});
</script>

{#if app.notifications !== undefined}
    <NotificationList notifications={app.notifications} feed="mentions" />
{/if}
