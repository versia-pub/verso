<script lang="ts">
import type { Snippet } from "svelte";
import { page } from "$app/state";
import { usePageTopBar } from "../../lib/app/page-top-bar.svelte.ts";
import NotificationsWaiting from "../../lib/features/notifications/notifications-waiting.svelte";
import { useApp } from "../../lib/ui/app-context.ts";
import LinkTabs from "../../lib/ui/link-tabs.svelte";
import Sheet from "../../lib/ui/sheet.svelte";

type Props = {
    children: Snippet;
};

let { children }: Props = $props();

const app = useApp();
usePageTopBar(() => ({ title: "Notifications", back: null }));

const notifications = $derived(app.notifications);
const tab = $derived(
    page.route.id === "/notifications/requests"
        ? "requests"
        : page.route.id === "/notifications/mentions"
        ? "mentions"
        : "all",
);
const tabs = $derived([
    { href: "/notifications", label: "All" },
    { href: "/notifications/mentions", label: "Mentions" },
    {
        href: "/notifications/requests",
        label: "Requests",
        count: notifications?.requests.count,
    },
]);
</script>

<svelte:head>
    <title>Notifications - Verso</title>
</svelte:head>

<Sheet title="Notifications" hideTitle flush aria-busy={app.session.loading}>
    {#if !app.session.expectsSignedIn}
        <p class="notifications__message">Log in to see your notifications.</p>
    {:else}
        <div class="notifications__tabs">
            <LinkTabs label="Notifications" {tabs} />
        </div>
        {#if notifications === undefined || app.store === undefined || app.client === undefined}
            <NotificationsWaiting {tab} />
        {:else}
            {#key notifications}
                {@render children()}
            {/key}
        {/if}
    {/if}
</Sheet>

<style>
@layer components {
    .notifications__tabs {
        padding: 0 calc(var(--post-inset) - var(--tab-pad)) var(--space-2);
    }

    .notifications__tabs :global(.link-tabs) {
        margin-block-end: 0;
    }

    .notifications__message {
        margin: 0;
        padding: var(--space-4) var(--post-inset);
    }
}
</style>
