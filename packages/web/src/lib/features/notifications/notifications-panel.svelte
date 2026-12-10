<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import { brandIcon } from "../../ui/brand.ts";
import { useApp } from "../../ui/app-context.ts";
import ButtonTabs from "../../ui/button-tabs.svelte";
import { EMPTY_ALL, EMPTY_MENTIONS } from "./empty.ts";
import NotificationList from "./notification-list.svelte";
import RequestList from "./request-list.svelte";

type Props = HTMLAttributes<HTMLElement>;

/** How many rows a tab shows. The rest are on the notifications page. */
const LIMIT = 20;

let { ...rest }: Props = $props();

const app = useApp();
const id = $props.id();

let selected = $state("all");
let scroller = $state<HTMLElement>();

const notifications = $derived(app.notifications);
const tabs = $derived([
    { id: "all", label: "All" },
    { id: "mentions", label: "Mentions" },
    { id: "requests", label: "Requests", count: notifications?.requests.count },
]);

// The tabs share one scroller, so each starts at its top.
const select = (tab: string): void => {
    selected = tab;
    scroller?.scrollTo({ top: 0 });
};
</script>

<section {...rest} class="notifications-panel" aria-labelledby="{id}-title">
    <h2 class="notifications-panel__title" id="{id}-title">Notifications</h2>
    <div class="notifications-panel__tabs">
        <ButtonTabs
            label="Notifications"
            idPrefix={id}
            {tabs}
            {selected}
            onselect={select}
        />
    </div>
    <div
        class="notifications-panel__scroll"
        role="tabpanel"
        id="{id}-panel"
        aria-labelledby="{id}-tab-{selected}"
        bind:this={scroller}
    >
        {#if notifications === undefined || app.store === undefined || app.client === undefined}
            <p class="notifications-panel__text">Loading notifications…</p>
        {:else}
            {@const client = app.client}
            {@const store = app.store}
            {@const domain = app.instance?.domain ?? location.host}
            {#key notifications}
                {#if selected === "requests"}
                    <RequestList
                        {notifications}
                        {store}
                        {domain}
                        toast={(message) => app.toasts.show(message, "error")}
                        limit={LIMIT}
                    />
                {:else}
                    {@const all = selected === "all"}
                    {#key selected}
                        <NotificationList
                            feed={all ? notifications.all : notifications.mentions}
                            empty={all ? EMPTY_ALL : EMPTY_MENTIONS}
                            {store}
                            {domain}
                            instanceIcon={app.instance && brandIcon(app.instance.icon)}
                            actions={app.actions}
                            lookup={app.lookup}
                            compact
                            onreply={(status) => app.composer.open({ replyTo: status })}
                            toast={(message) => app.toasts.show(message, "error")}
                            viewerId={app.session.currentId}
                            requests={notifications.requests}
                            loadAccounts={(key) => client.groupedNotifications.accounts(key)}
                            markerLoaded={notifications.unread.loaded}
                            marker={notifications.unread.marker}
                            onseen={all ? (newest) => void notifications.unread.markRead(newest) : undefined}
                            limit={LIMIT}
                            {scroller}
                        />
                    {/key}
                {/if}
            {/key}
        {/if}
    </div>
    <div class="notifications-panel__footer">
        <a class="notifications-panel__all" href="/notifications">All notifications</a>
    </div>
</section>

<style>
@layer components {
    .notifications-panel {
        --notifications-panel-inset: 1.125rem;

        display: flex;
        flex-direction: column;
        max-height: calc(100dvh - 2 * var(--space-5));
        overflow: clip;
        border: 1px solid var(--border);
        border-radius: var(--radius-lg);
        background: var(--surface);
    }

    .notifications-panel__title {
        flex: none;
        margin: 0;
        padding: var(--space-4) var(--notifications-panel-inset) var(--space-2);
        font-size: var(--text-lg);
        font-weight: 600;
    }

    .notifications-panel__tabs {
        flex: none;
        padding: 0 var(--notifications-panel-inset) var(--space-2);
        border-bottom: 1px solid var(--border);
    }

    .notifications-panel__scroll {
        --sheet-inset: var(--notifications-panel-inset);
        --notification-list-top: var(--space-2);

        flex: 1 1 auto;
        min-height: 0;
        padding-inline: var(--sheet-inset);
        overflow-y: auto;
        overscroll-behavior: contain;
    }

    /* The tabs' line is the first row's divider. */
    .notifications-panel__scroll :global(:is(.notification-list__item, .request-list__item):first-child) {
        border-top-color: transparent;
    }

    .notifications-panel__text {
        margin-block: var(--space-4);
        color: var(--muted);
    }

    .notifications-panel__footer {
        flex: none;
        padding: var(--space-3) var(--notifications-panel-inset);
        border-top: 1px solid var(--border);
    }

    /* A 44px hit area that takes no space, so the footer's padding stays even. */
    .notifications-panel__all {
        position: relative;

        &::after {
            content: "";
            position: absolute;
            inset: calc((1lh - var(--size-target)) / 2) 0;
        }
    }
}
</style>
