<script lang="ts">
import type { Account } from "../../api/mod.ts";
import { type Page, PagedList } from "../../load/paged-list.svelte.ts";
import Avatar from "../../ui/avatar.svelte";
import { avatarKey } from "../../ui/avatar-key.ts";
import PagedListView from "../../ui/paged-list-view.svelte";
import EmojiText from "../../ui/status/emoji-text.svelte";
import { handleOf } from "../../ui/status/handle.ts";
import { hasMore, mergePeople, type Person, personOf } from "./row.ts";

type Props = {
    /** The accounts of the group that are known, which the list starts with. */
    people: readonly Person[];
    /** How many accounts caused the group. */
    count: number;
    groupKey: string;
    /** Gets the first page of the group's accounts. */
    loadAccounts: (groupKey: string) => Promise<Page<Account>>;
    /** The instance's domain, for the handle of a local account. */
    domain: string;
};

let { people, count, groupKey, loadAccounts, domain }: Props = $props();

const list = new PagedList<Account>(() => loadAccounts(groupKey));

const listed = $derived(
    mergePeople(people, list.items.map((account) => personOf(account.id, account))),
);
const more = $derived(hasMore(count, listed.length, list.started, list.done));
</script>

{#snippet row(person: Person)}
    <li class="notification-accounts__item">
    <Avatar name={person.name} src={person.avatar} size={30}
        data-avatar={person.url === undefined || person.acct === "" ? undefined : avatarKey(person.acct)} />
    <span class="notification-accounts__who">
            {#if person.url === undefined}
                <span class="notification-accounts__name">
                    <EmojiText text={person.name} emojis={person.emojis} />
                </span>
            {:else}
                <a class="notification-accounts__name notification-accounts__link"
                    href={person.url}><EmojiText text={person.name} emojis={person.emojis} /></a>
            {/if}
            {#if person.acct !== ""}
                <span class="notification-accounts__handle">{handleOf(person.acct, domain)}</span>
            {/if}
        </span>
</li>
{/snippet}

<div class="notification-accounts">
    <PagedListView
        state={list}
        items={listed}
        text={{ loading: "Loading…", error: "Couldn't load the accounts.", more: "Show more" }}
        paged={more && !list.done}
        watch={false}
        autoload={listed.length === 0}
        {row}
    />
</div>

<style>
@layer components {
    .notification-accounts {
        padding-block-start: var(--space-1);
    }

    .notification-accounts :global(.paged-list-view__list) {
        display: grid;
        margin: 0 0 var(--space-2);
    }

    /* These are made for a sheet's edge; here they start under the avatars. */
    .notification-accounts :global(:is(.paged-list-view__message, .list-footer__error)) {
        padding: 0;
    }

    .notification-accounts :global(.list-more) {
        justify-content: flex-start;
        padding-block: 0;
        border-top: 0;
    }

    .notification-accounts__item {
        position: relative;
        display: flex;
        align-items: center;
        gap: var(--space-3);
        min-height: var(--size-target);
    }

    .notification-accounts__who {
        display: grid;
        min-width: 0;
    }

    .notification-accounts__name {
        overflow: hidden;
        color: var(--text);
        font-family: var(--font-display);
        font-weight: 600;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    /* Stretches the link over the whole row, so it is at least as tall as a target. */
    .notification-accounts__link {
        text-decoration: none;

        &:hover,
        &:focus-visible {
            text-decoration: underline;
        }

        &::after {
            content: "";
            position: absolute;
            inset: 0;
        }
    }

    .notification-accounts__handle {
        overflow: hidden;
        color: var(--muted);
        font-size: var(--text-meta);
        text-overflow: ellipsis;
        white-space: nowrap;
    }
}
</style>
