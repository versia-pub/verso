<script lang="ts">
import NotificationList from "../../../lib/features/notifications/notification-list.svelte";
import { useApp } from "../../../lib/ui/app-context.ts";

const app = useApp();
</script>

{#if app.notifications !== undefined}
    <NotificationList notifications={app.notifications} feed="mentions" />
{/if}
