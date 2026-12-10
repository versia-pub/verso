<script lang="ts">
import { tick } from "svelte";
import type { TransitionConfig } from "svelte/transition";
import { useApp } from "../../ui/app-context.ts";
import EmptyState from "../../ui/empty-state.svelte";
import ListEnd from "../../ui/list-end.svelte";
import ListMore from "../../ui/list-more.svelte";
import ListNotice from "../../ui/list-notice.svelte";
import { collapse } from "../../ui/motion.ts";
import { domainOf } from "../status/app-status.ts";
import { focusAfterAnswer } from "./answered.ts";
import { EMPTY_REQUESTS } from "./empty.ts";
import NotificationRequest from "./notification-request.svelte";
import type { NotificationsState } from "./notifications.svelte.ts";
import { personOf } from "./row.ts";

type Props = {
    /** Where the follow requests are read from, each time, so the list follows their changes. */
    notifications: NotificationsState;
    /** Shows only the first `limit` requests, with no way to load older ones. */
    limit?: number;
};

let { notifications, limit }: Props = $props();

const app = useApp();

let list = $state<HTMLElement>();
let text = $state<HTMLElement>();

const requests = () => notifications.requests;
const ids = $derived(requests().ids.slice(0, limit));
const empty = $derived(requests().ids.length === 0);
const firstLoad = $derived(empty && !requests().done && requests().error === undefined);
const more = $derived(
    !requests().done && !requests().loading && requests().error === undefined,
);

// Loads a page when there is none to show and more to get. An error stops it until Retry.
$effect(() => {
    const { ids, done, loading, error } = requests();
    if (ids.length === 0 && !done && !loading && error === undefined) void requests().loadMore();
});

// The requests that were answered and then left the list, which collapse as they go.
const collapsing = new Set<string>();
let listed: readonly string[] = [];

// Runs before the rows are removed. A transition can't read this safely, since its component may be going.
$effect.pre(() => {
    const { ids } = requests();
    for (const id of listed) {
        if (!ids.includes(id) && requests().outcome(id) !== undefined) collapsing.add(id);
    }

    listed = ids;
});

// Focus in a collapsing row goes to the text, or to the list.
const leave = (node: HTMLElement, id: string): TransitionConfig => {
    if (!collapsing.delete(id)) return { duration: 0 };

    if (node.contains(document.activeElement)) {
        void tick().then(() => (empty ? text : list)?.focus({ preventScroll: !empty }));
    }

    return collapse(node);
};
</script>

<div class="request-list" aria-busy={requests().loading}>
    {#if firstLoad}
        <p class="request-list__message" tabindex="-1" bind:this={text}>Loading follow requests…</p>
    {:else if empty && requests().done}
        <div class="request-list__empty" tabindex="-1" bind:this={text}><EmptyState {...EMPTY_REQUESTS} /></div>
    {:else if !empty}
        <ul class="request-list__list" tabindex="-1" bind:this={list}>
            {#each ids as id (id)}
                <li class="request-list__item" data-id={id} out:leave|global={id}>
                    <!-- Read through `notifications`: `requests()` is memoised and hides the outcome. -->
                    <NotificationRequest
                        who={personOf(id, app.store?.account(id))}
                        compact
                        unread={false}
                        domain={domainOf(app)}
                        requests={notifications.requests}
                        toast={(message) => app.toasts.show(message, "error")}
                        onanswered={() => void focusAfterAnswer(list, id)}
                    />
                </li>
            {/each}
        </ul>
    {/if}

    {#if requests().error !== undefined}
        <ListNotice
            message="Couldn't load follow requests."
            action="Retry"
            onaction={() => requests().loadMore()}
            alert
        />
    {:else if !empty && limit === undefined}
        {#if requests().done}
            <ListEnd bind:element={text} />
        {:else}
            <ListMore
                onload={() => void requests().loadMore()}
                loading={requests().loading}
                label="Load older requests"
                watch={more}
            />
        {/if}
    {/if}
</div>

<style>
@layer components {
    .request-list {
        /* Lets the dividers run to the edges of the sheet, past its padding. */
        --request-list-bleed: calc(-1 * var(--sheet-inset, var(--space-5)));
        --request-list-divider: color-mix(in srgb, var(--text) 14%, transparent);
    }

    .request-list__list {
        margin: 0 var(--request-list-bleed);
        padding: 0;
        list-style: none;
    }

    .request-list__list:focus-visible {
        outline-offset: -3px;
    }

    .request-list__item {
        border-top: 1px solid var(--request-list-divider);
    }

    /* Inset, so the panel's scroll box doesn't clip the ring after focus lands here. */
    .request-list__empty:focus-visible {
        outline-offset: -3px;
    }

    .request-list__message {
        margin: 0;
        color: var(--muted);
    }
}
</style>
