<script lang="ts">
import type { Account } from "../../api/mod.ts";
import { type Page, PagedList } from "../../load/paged-list.svelte.ts";
import Avatar from "../../ui/avatar.svelte";
import { avatarKey } from "../../ui/avatar-key.ts";
import Button from "../../ui/button.svelte";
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

<div class="notification-accounts">
    <ul class="notification-accounts__list">
        {#each listed as person (person.id)}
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
        {/each}
    </ul>

    {#if list.error !== undefined}
        <div class="notification-accounts__error" role="alert">
            <p class="notification-accounts__message">Couldn't load the accounts.</p>
            <Button variant="soft" onclick={() => void list.loadMore()}>Retry</Button>
        </div>
    {:else if more}
        <Button variant="soft" aria-disabled={list.loading} onclick={() => {
            if (!list.loading) void list.loadMore();
        }}>
            {list.loading ? "Loading…" : "Show more"}
        </Button>
    {/if}
</div>

<style>
@layer components {
    .notification-accounts {
        display: grid;
        justify-items: start;
        gap: var(--space-1);
        padding-block-start: var(--space-1);
    }

    .notification-accounts__list {
        display: grid;
        justify-self: stretch;
        margin: 0 0 var(--space-2);
        padding: 0;
        list-style: none;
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

    .notification-accounts__error {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-3);
    }

    .notification-accounts__message {
        margin: 0;
        color: var(--muted);
    }
}
</style>
