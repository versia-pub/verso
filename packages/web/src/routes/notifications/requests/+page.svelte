<script lang="ts">
import RequestList from "../../../lib/features/notifications/request-list.svelte";
import { useApp } from "../../../lib/ui/app-context.ts";

const app = useApp();
</script>

{#if app.notifications !== undefined}
    <RequestList notifications={app.notifications} />
{/if}
