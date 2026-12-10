<script lang="ts">
import { tick } from "svelte";
import type { TransitionConfig } from "svelte/transition";
import type { StoreState } from "../../store/state.svelte.ts";
import Button from "../../ui/button.svelte";
import EmptyState from "../../ui/empty-state.svelte";
import { collapse } from "../../ui/motion.ts";
import { focusAfterAnswer } from "./answered.ts";
import { EMPTY_REQUESTS } from "./empty.ts";
import NotificationRequest from "./notification-request.svelte";
import type { NotificationsState } from "./notifications.svelte.ts";
import { personOf } from "./row.ts";

type Props = {
    /** Where the follow requests are read from, each time, so the list follows their changes. */
    notifications: NotificationsState;
    /** Where the requesting accounts are looked up. */
    store: StoreState;
    /** The instance's domain, for the handle of a local account. */
    domain: string;
    /** Shows a message when answering fails. */
    toast: (message: string) => void;
    /** Shows only the first `limit` requests, with no way to load older ones. */
    limit?: number;
};

/** How far before the end of the list the next page starts to load, in pixels. */
const PRELOAD = 600;

let { notifications, store, domain, toast, limit }: Props = $props();

let sentinel = $state<HTMLElement>();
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

// A new observer reports whether the sentinel is on screen, so a page that doesn't fill it asks again.
$effect(() => {
    if (sentinel === undefined || empty || !more) return;

    const observer = new IntersectionObserver((entries) => {
        if (entries.some(({ isIntersecting }) => isIntersecting)) {
            void requests().loadMore();
        }
    }, { rootMargin: `0px 0px ${PRELOAD}px 0px` });
    observer.observe(sentinel);

    return () => observer.disconnect();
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
                        who={personOf(id, store.account(id))}
                        compact
                        unread={false}
                        {domain}
                        requests={notifications.requests}
                        {toast}
                        onanswered={() => void focusAfterAnswer(list, id)}
                    />
                </li>
            {/each}
        </ul>
    {/if}

    {#if requests().error !== undefined}
        <div class="request-list__notice" role="alert">
            <p class="request-list__message">Couldn't load follow requests.</p>
            <Button variant="soft" onclick={() => requests().loadMore()}>Retry</Button>
        </div>
    {:else if !empty && limit === undefined}
        {#if requests().done}
            <p class="request-list__end" tabindex="-1" bind:this={text}>You're all caught up.</p>
        {:else}
            <div class="request-list__more">
                <div class="request-list__sentinel" bind:this={sentinel}></div>
                <Button variant="soft" onclick={() => requests().loadMore()}>
                    {requests().loading ? "Loading…" : "Load older requests"}
                </Button>
            </div>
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

    .request-list__notice {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        margin-block: var(--space-2);
        padding: var(--space-3) var(--space-4);
        border-radius: var(--radius-md);
        background: var(--soft);
    }

    /* Reads as a button on the box, and still shows its hover. */
    .request-list__notice :global(.button.button--soft) {
        background: var(--surface);

        &:hover {
            border-color: var(--muted);
            background: color-mix(in srgb, var(--text) 6%, var(--surface));
            filter: none;
        }
    }

    /* Inset, so the panel's scroll box doesn't clip the ring after focus lands here. */
    .request-list__empty:focus-visible {
        outline-offset: -3px;
    }

    .request-list__message {
        margin: 0;
        color: var(--muted);
    }

    .request-list__notice .request-list__message {
        color: var(--text);
    }

    .request-list__more {
        display: flex;
        margin-inline: var(--request-list-bleed);
        justify-content: center;
        padding-block: var(--space-4);
        border-top: 1px solid var(--border);
    }

    .request-list__end {
        margin: 0 var(--request-list-bleed);
        padding-block: var(--space-5) var(--space-2);
        border-top: 1px solid var(--border);
        color: var(--muted);
        text-align: center;
    }
}
</style>
