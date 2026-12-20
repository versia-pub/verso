<script lang="ts">
import type { Account } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import ListOriginal from "../../ui/list-original.svelte";
import LoadState from "../../ui/load-state.svelte";
import { originalUrl } from "../../ui/original.ts";
import PagedListView from "../../ui/paged-list-view.svelte";
import { plainNameOf } from "../../ui/status/name.ts";
import { FollowList } from "./follow-list.svelte.ts";
import ProfilePerson from "./profile-person.svelte";
import type { FollowSide } from "./tabs.ts";

type Props = {
    account: Account;
    side: FollowSide;
};

let { account, side }: Props = $props();

const app = useApp();

const TEXT: Record<
    FollowSide,
    { label: string; loading: string; empty: string; hidden: string; error: string }
> = {
    followers: {
        label: "Followers",
        loading: "Loading followers…",
        empty: "No followers yet.",
        hidden: "hides who follows them.",
        error: "Couldn't load followers.",
    },
    following: {
        label: "Follows",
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

let people = $state<HTMLElement>();
let notice = $state<HTMLElement>();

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

// Shown from a failure until a load succeeds, so the first load shows no loading text.
const relationships = $derived(list?.relationships);
const relating = $derived(
    relationships === undefined || relationships.error === undefined
        ? "ready"
        : relationships.status,
);

const retryRelationships = async (): Promise<void> => {
    await relationships?.run();

    // The notice empties once they load, so focus moves on to the rows.
    if (relationships?.status === "ready" && notice?.contains(document.activeElement)) {
        people?.focus({ preventScroll: true });
    }
};
</script>

{#snippet originalEnd()}
    {#if original !== undefined}
        <ListOriginal text="Some people may be missing." href={original} />
    {/if}
{/snippet}

{#snippet before()}
    {#if relationships !== undefined}
        <div
    class={["profile-people__relationships", relating !== "ready" && "profile-people__relationships--shown"]}
    bind:this={notice}
>
    <LoadState
        status={relating}
        onretry={() => void retryRelationships()}
        loading="Loading follow buttons…"
        failed="Couldn't load follow buttons."
    />
</div>
    {/if}
{/snippet}

{#snippet row(personId: string)}
    {@const person = app.store?.account(personId)}
    {#if person !== undefined}
        <li class="profile-people__item">
    <ProfilePerson account={person} />
</li>
    {/if}
{/snippet}

{#snippet empty()}
    <p class="profile-people__message">{text.empty}</p>
{/snippet}

<div class="profile-people">
    {#if hidden}
        <p class="profile-people__message">{plainNameOf(account)} {text.hidden}</p>
    {:else if list !== undefined}
        <PagedListView
            state={list}
            items={list.ids}
            text={{ loading: text.loading, error: text.error, more: "Load more" }}
            label={text.label}
            autoload
            noticeInset="var(--post-inset)"
            bind:list={people}
            {before}
            {row}
            {empty}
            end={original === undefined ? undefined : originalEnd}
        />
    {/if}
</div>

<style>
@layer components {
    .profile-people {
        --paged-list-message-padding: var(--space-4) var(--post-inset);
    }

    .profile-people__item {
        border-top: 1px solid var(--border);
    }

    .profile-people__message {
        margin: 0;
        padding: var(--paged-list-message-padding);
        color: var(--muted);
    }

    .profile-people__relationships {
        padding-inline: var(--post-inset);

        &.profile-people__relationships--shown {
            padding-block: var(--space-2);
        }
    }
}
</style>
