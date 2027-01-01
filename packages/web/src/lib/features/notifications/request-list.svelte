<script lang="ts">
import { useApp } from "../../ui/app-context.ts";
import EmptyState from "../../ui/empty-state.svelte";
import PagedListView from "../../ui/paged-list-view.svelte";
import { personOf } from "../../ui/person.ts";
import { domainOf } from "../status/app-status.ts";
import { collapseAnswered, focusAfterAnswer } from "./answered.svelte.ts";
import { EMPTY_REQUESTS } from "./empty.ts";
import type { NotificationsState } from "./notifications.svelte.ts";
import RequestRow from "./request-row.svelte";
import RequestsSkeleton from "./requests-skeleton.svelte";

type Props = {
    /** Where the follow requests are read from. */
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

const leave = collapseAnswered({
    ids: () => requests().ids,
    answered: (id) => requests().outcome(id) !== undefined,
    focus: () => (empty ? text : list),
});
</script>

{#snippet row(id: string)}
    <li class="request-list__item" data-id={id} out:leave|global={id}>
    <RequestRow
        who={personOf(id, app.store?.account(id))}
        domain={domainOf(app)}
        requests={notifications.requests}
        onanswered={() => void focusAfterAnswer(list, id)}
    />
</li>
{/snippet}

{#snippet skeleton()}
    <RequestsSkeleton />
{/snippet}

{#snippet emptyState()}
    <EmptyState {...EMPTY_REQUESTS} />
{/snippet}

<PagedListView
    state={requests()}
    items={ids}
    text={{
        what: "follow requests",
        more: "Load older requests",
    }}
    paged={limit === undefined}
    autoload
    bind:list
    bind:emptyElement={text}
    {row}
    {skeleton}
    empty={emptyState}
/>

<style>
@layer components {
    :global(.paged-list-view__list:has(> .request-list__item)) {
        padding-block: var(--space-2);
    }

    /* No lines between rows. */
    .request-list__item {
        border-top-width: 0;
    }
}
</style>
