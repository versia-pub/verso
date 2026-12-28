<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import { useApp } from "../../ui/app-context.ts";
import ButtonTabs from "../../ui/button-tabs.svelte";
import NotificationList from "./notification-list.svelte";
import NotificationsWaiting from "./notifications-waiting.svelte";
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
const feed = $derived(selected === "mentions" ? "mentions" : "all");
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
    <h2 class="visually-hidden" id="{id}-title">Notifications</h2>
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
            <NotificationsWaiting tab={selected === "requests" ? "requests" : feed} compact />
        {:else}
            {#key notifications}
                {#if selected === "requests"}
                    <RequestList {notifications} limit={LIMIT} />
                {:else}
                    {#key feed}
                        <NotificationList
                            {notifications}
                            {feed}
                            compact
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
        --edge: var(--border);

        display: flex;
        flex-direction: column;
        height: calc(100dvh - 2 * var(--space-5));
        overflow: clip;
        border: var(--line) solid var(--edge);
        box-shadow: var(--edge-ring);
        border-radius: var(--radius-lg);
        background: var(--surface);
    }

    .notifications-panel__tabs {
        --tabs-height: var(--size-row);

        flex: none;
        padding-inline: calc(var(--post-inset) - var(--tab-pad));
        border-bottom: var(--line) solid var(--border);
    }

    /* The panel clips and the rows follow right below, so the ring is inside the tab. */
    .notifications-panel__tabs :global(.tab) {
        outline-offset: calc(-1 * var(--focus-width));
    }

    .notifications-panel__scroll {
        display: flex;
        flex: 1 1 auto;
        flex-direction: column;
        min-height: 0;
        overflow-y: auto;
        overscroll-behavior: contain;
    }

    /* The tabs' line is the first row's divider. */
    .notifications-panel__scroll {
        --first-divider: transparent;
    }

    .notifications-panel__footer {
        flex: none;
        padding: var(--space-3) var(--post-inset);
        border-top: var(--line) solid var(--border);
    }

    /* A hit area that takes no space, so the footer's padding stays even. */
    .notifications-panel__all {
        position: relative;
        text-decoration: none;

        &:hover,
        &:focus-visible {
            text-decoration: underline;
        }

        &::after {
            content: "";
            position: absolute;
            inset: calc((100% - var(--size-target)) / 2) 0;
        }
    }
}
</style>
