<script lang="ts">
import { untrack } from "svelte";
import type { Account } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import ListEnd from "../../ui/list-end.svelte";
import ListMore from "../../ui/list-more.svelte";
import ListNotice from "../../ui/list-notice.svelte";
import ListOriginal from "../../ui/list-original.svelte";
import { originalUrl } from "../../ui/original.ts";
import { plainNameOf } from "./account-text.ts";
import { FollowList } from "./follow-list.svelte.ts";
import ProfilePerson from "./profile-person.svelte";
import type { FollowSide } from "./tabs.ts";

type Props = {
    account: Account;
    side: FollowSide;
};

let { account, side }: Props = $props();

const app = useApp();

const TEXT: Record<FollowSide, { loading: string; empty: string; hidden: string; error: string }> =
    {
        followers: {
            loading: "Loading followers…",
            empty: "No followers yet.",
            hidden: "hides who follows them.",
            error: "Couldn't load followers.",
        },
        following: {
            loading: "Loading follows…",
            empty: "Not following anyone yet.",
            hidden: "hides who they follow.",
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

const ids = $derived(list?.ids ?? []);
const firstLoad = $derived(
    list !== undefined && ids.length === 0 && !list.done && list.error === undefined,
);
const more = $derived(list !== undefined && !list.loading && list.error === undefined);

// The first page, when there is a list. The rest comes from the button or the end of the page.
$effect(() => {
    if (list !== undefined) untrack(() => void list.loadMore());
});
</script>

{#snippet originalEnd()}
    {#if original !== undefined}
        <ListOriginal text="Some people may be missing." href={original} />
    {/if}
{/snippet}

<div class="profile-people" aria-busy={list?.loading}>
    {#if hidden}
        <p class="profile-people__message">{plainNameOf(account)} {text.hidden}</p>
    {:else if firstLoad}
        <p class="profile-people__message">{text.loading}</p>
    {:else if list !== undefined && ids.length === 0 && list.done}
        <p class="profile-people__message">{text.empty}</p>
        {#if original !== undefined}
            <p class="profile-people__message profile-people__message--end">
                <ListOriginal text="Some people may be missing." href={original} />
            </p>
        {/if}
    {:else if ids.length > 0}
        <ul class="profile-people__list">
            {#each ids as personId (personId)}
                {@const person = app.store?.account(personId)}
                {#if person !== undefined}
                    <li class="profile-people__item"><ProfilePerson account={person} /></li>
                {/if}
            {/each}
        </ul>
    {/if}

    {#if list !== undefined}
        {#if list.error !== undefined}
            <div class="profile-people__notice">
                <ListNotice
                    message={text.error}
                    action="Retry"
                    onaction={() => void list.loadMore()}
                    alert
                />
            </div>
        {:else if ids.length > 0}
            {#if list.done}
                <ListEnd children={original === undefined ? undefined : originalEnd} />
            {:else}
                <ListMore
                    onload={() => void list.loadMore()}
                    loading={list.loading}
                    label="Load more"
                    watch={more}
                />
            {/if}
        {/if}
    {/if}
</div>

<style>
@layer components {
    .profile-people__list {
        margin: 0;
        padding: 0;
        list-style: none;
    }

    .profile-people__item {
        border-top: 1px solid var(--border);
    }

    .profile-people__message {
        margin: 0;
        padding: var(--space-4) var(--post-inset);
        color: var(--muted);
    }

    .profile-people__message--end {
        margin-block-start: var(--space-2);
        padding-block-start: 0;
    }

    .profile-people__notice {
        padding-inline: var(--post-inset);
    }
}
</style>
