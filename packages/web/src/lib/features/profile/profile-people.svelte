<script lang="ts">
import type { Account } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import EmptyState from "../../ui/empty-state.svelte";
import ListOriginal from "../../ui/list-original.svelte";
import { originalUrl } from "../../ui/original.ts";
import { plainNameOf } from "../../ui/status/name.ts";
import { hiddenEmpty, SIDE_EMPTY } from "./empty.ts";
import { FollowList } from "./follow-list.svelte.ts";
import PeopleList from "./people-list.svelte";
import type { FollowSide } from "./tabs.ts";

type Props = {
    account: Account;
    side: FollowSide;
};

let { account, side }: Props = $props();

const app = useApp();

const TEXT: Record<FollowSide, { label: string; loading: string; error: string }> = {
    followers: {
        label: "Followers",
        loading: "Loading followers…",
        error: "Couldn't load followers.",
    },
    following: {
        label: "Follows",
        loading: "Loading follows…",
        error: "Couldn't load follows.",
    },
};

// Keyed on the id, since the account object changes with every update to it.
const id = $derived(account.id);
const hidden = $derived(account.hide_collections === true && id !== app.session.currentId);
const text = $derived(TEXT[side]);
const original = $derived(originalUrl(account.url, location.origin));

const list = $derived.by(() => {
    const { client, store, session } = app;
    if (client === undefined || store === undefined || hidden) return undefined;

    // Read here, so that the list is made again when they change.
    const { accounts } = client;
    const owner = id;
    const wanted = side;

    return new FollowList({
        list: (query) => accounts[wanted](owner, query),
        relationships: session.signedIn ? (ids) => accounts.relationships(ids) : undefined,
        store: store.store,
    });
});
</script>

{#snippet originalEnd()}
    {#if original !== undefined}
        <ListOriginal text="Some people may be missing." href={original} />
    {/if}
{/snippet}

{#snippet empty()}
    <EmptyState {...SIDE_EMPTY[side]} />
{/snippet}

{#if hidden}
    <EmptyState class="profile-people__hidden" {...hiddenEmpty(side, plainNameOf(account))} />
{:else if list !== undefined}
    <PeopleList
    {list}
    text={{ loading: text.loading, error: text.error, more: "Load more" }}
    label={text.label}
    {empty}
    end={original === undefined ? undefined : originalEnd}
/>
{/if}

<style>
@layer components {
    /* Centred in the space left, though the page's status region follows it. */
    :global(.profile-people__hidden) {
        margin-block: auto;
    }
}
</style>
