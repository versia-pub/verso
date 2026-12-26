<script lang="ts">
import type { Snippet } from "svelte";
import { page } from "$app/state";
import { usePageTopBar } from "../../lib/app/page-top-bar.svelte.ts";
import NotificationsWaiting from "../../lib/features/notifications/notifications-waiting.svelte";
import { useApp } from "../../lib/ui/app-context.ts";
import LinkTabs from "../../lib/ui/link-tabs.svelte";
import LoginPrompt from "../../lib/ui/login-prompt.svelte";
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

<Sheet
    class="notifications"
    title="Notifications"
    hideTitle
    flush
    aria-busy={app.session.loading}
>
    {#if !app.session.expectsSignedIn}
        <LoginPrompt title="Log in to see your notifications" />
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
    :global(.notifications) {
        --sheet-top: 0;
    }

    .notifications__tabs {
        padding: calc((var(--size-row) - var(--size-touch)) / 2)
            calc(var(--post-inset) - var(--tab-pad));
    }

    .notifications__tabs :global(.link-tabs) {
        margin-block-end: 0;
    }
}
</style>
