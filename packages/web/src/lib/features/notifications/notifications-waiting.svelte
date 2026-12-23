<script lang="ts">
import { useApp } from "../../ui/app-context.ts";
import EmptyState from "../../ui/empty-state.svelte";
import { failedEmpty } from "../../ui/empty.ts";
import NotificationsSkeleton from "./notifications-skeleton.svelte";
import RequestsSkeleton from "./requests-skeleton.svelte";

type Props = {
    /** The tab that shows once the viewer's account is known. */
    tab: "all" | "mentions" | "requests";
    /** Shows rows shaped like the side panel's. */
    compact?: boolean;
};

let { tab, compact = false }: Props = $props();

const app = useApp();

// The notice at the top of the app says what went wrong and has the Retry button.
const failed = $derived(
    !app.session.loading && !app.session.pending && app.errors.length > 0,
);
</script>

{#if failed}
    <EmptyState {...failedEmpty("Couldn't load notifications")} />
{:else if tab === "requests"}
    <RequestsSkeleton />
{:else}
    <NotificationsSkeleton feed={tab} {compact} />
{/if}
