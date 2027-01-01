<script lang="ts">
import type { Snippet } from "svelte";
import { page } from "$app/state";
import { usePageTopBar } from "../../lib/app/page-top-bar.svelte.ts";
import NotificationsWaiting from "../../lib/features/notifications/notifications-waiting.svelte";
import { useApp } from "../../lib/ui/app-context.ts";
import LinkTabs from "../../lib/ui/link-tabs.svelte";
import LoginPrompt from "../../lib/ui/login-prompt.svelte";
import PagePanel from "../../lib/ui/page-panel.svelte";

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

{#snippet tabBar()}
    <div class="notifications__tabs">
    <LinkTabs label="Notifications" {tabs} />
</div>
{/snippet}

<PagePanel
    class="notifications"
    title="Notifications"
    bar={app.session.expectsSignedIn ? tabBar : undefined}
    phoneBar={app.session.expectsSignedIn}
    aria-busy={app.session.loading}
>
    {#if !app.session.expectsSignedIn}
        <LoginPrompt title="Log in to see your notifications" />
    {:else if notifications === undefined || app.store === undefined || app.client === undefined}
        <NotificationsWaiting {tab} />
    {:else}
        {#key notifications}
            {@render children()}
        {/key}
    {/if}
</PagePanel>

<style>
@layer components {
    /* The bar's whole height, so the underline lies on its line. */
    .notifications__tabs {
        --tabs-height: calc(var(--size-bar) - var(--line));

        align-self: stretch;
        min-width: 0;
        margin-inline-start: calc(-1 * var(--tab-pad));
    }

    :global(.notifications) {
        container: notifications / inline-size;
    }

    /* Tabs that wrap make the bar taller than the room focus leaves for it. */
    @container notifications (width < 22rem) {
        :global(.notifications > .panel__bar) {
            position: static;
        }
    }

    /* The top bar and the panel's edge are right above, so the ring is inside the tab. */
    .notifications__tabs :global(.tab) {
        outline-offset: calc(-1 * var(--focus-width));
    }
}
</style>
