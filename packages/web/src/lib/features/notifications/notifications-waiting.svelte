<script lang="ts">
import { useApp } from "../../ui/app-context.ts";
import CheckFailed from "../../ui/check-failed.svelte";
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

// A toast says what went wrong.
const failed = $derived(
    app.failed && !app.session.loading && (!app.session.pending || app.rechecking),
);
</script>

{#if failed}
    <!-- The side panel stands beside a page that says it too. -->
    <CheckFailed message="Couldn't load notifications." alert={!compact} />
{:else if tab === "requests"}
    <RequestsSkeleton />
{:else}
    <NotificationsSkeleton feed={tab} {compact} />
{/if}
