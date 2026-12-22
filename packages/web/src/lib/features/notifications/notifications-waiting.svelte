<script lang="ts">
import { useApp } from "../../ui/app-context.ts";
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
    <p class="notifications-waiting__text">Couldn't load notifications.</p>
{:else if tab === "requests"}
    <RequestsSkeleton />
{:else}
    <NotificationsSkeleton feed={tab} {compact} />
{/if}

<style>
@layer components {
    .notifications-waiting__text {
        margin: 0;
        padding: var(--space-4) var(--post-inset);
        color: var(--muted);
    }
}
</style>
