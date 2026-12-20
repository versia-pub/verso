<script lang="ts">
import { tick } from "svelte";
import type { TransitionConfig } from "svelte/transition";
import { useApp } from "../../ui/app-context.ts";
import EmptyState from "../../ui/empty-state.svelte";
import { collapse } from "../../ui/motion.ts";
import PagedListView from "../../ui/paged-list-view.svelte";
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
const empty = $derived(ids.length === 0);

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

{#snippet row(id: string)}
    <li class="request-list__item" data-id={id} out:leave|global={id}>
    <!-- Read through `notifications`: `requests()` is memoised and hides the outcome. -->
    <NotificationRequest
        who={personOf(id, app.store?.account(id))}
        compact
        unread={false}
        domain={domainOf(app)}
        requests={notifications.requests}
        onanswered={() => void focusAfterAnswer(list, id)}
    />
</li>
{/snippet}

{#snippet emptyState()}
    <EmptyState {...EMPTY_REQUESTS} />
{/snippet}

<div class="request-list">
    <PagedListView
        state={requests()}
        items={ids}
        text={{
            loading: "Loading follow requests…",
            error: "Couldn't load follow requests.",
            more: "Load older requests",
        }}
        paged={limit === undefined}
        autoload
        bind:list
        bind:emptyElement={text}
        {row}
        empty={emptyState}
    />
</div>

<style>
@layer components {
    .request-list {
        /* Lets the dividers run to the edges of the sheet, past its padding. */
        --request-list-bleed: calc(-1 * var(--sheet-inset, var(--space-5)));
        --request-list-divider: color-mix(in srgb, var(--text) 14%, transparent);
    }

    .request-list :global(.paged-list-view__list) {
        margin: 0 var(--request-list-bleed);
    }

    .request-list__item {
        border-top: 1px solid var(--request-list-divider);
    }
}
</style>
