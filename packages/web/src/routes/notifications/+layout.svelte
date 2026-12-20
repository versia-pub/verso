<script lang="ts">
import type { Snippet } from "svelte";
import { useApp } from "../../lib/ui/app-context.ts";
import LinkTabs from "../../lib/ui/link-tabs.svelte";
import Sheet from "../../lib/ui/sheet.svelte";

type Props = {
    children: Snippet;
};

let { children }: Props = $props();

const app = useApp();

const notifications = $derived(app.notifications);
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

<Sheet title="Notifications" hideTitle aria-busy={app.session.loading}>
    {#if !app.session.loading && !app.session.signedIn}
        <p>Log in to see your notifications.</p>
    {:else if notifications === undefined || app.store === undefined || app.client === undefined}
        <p>Loading notifications…</p>
    {:else}
        <LinkTabs label="Notifications" {tabs} />
        {#key notifications}
            {@render children()}
        {/key}
    {/if}
</Sheet>
