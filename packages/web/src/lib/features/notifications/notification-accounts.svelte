<script lang="ts">
import type { Account } from "../../api/mod.ts";
import { type Page, PagedList } from "../../load/paged-list.svelte.ts";
import PagedListView from "../../ui/paged-list-view.svelte";
import PersonRow from "../../ui/person.svelte";
import { type Person, personOf } from "../../ui/person.ts";
import { hasMore, mergePeople } from "./row.ts";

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
    <PersonRow who={person} {domain} link />
</li>
{/snippet}

<div class="notification-accounts">
    <PagedListView
        state={list}
        items={listed}
        text={{ loading: "Loading…", what: "people", more: "Show more" }}
        paged={more && !list.done}
        watch={false}
        autoload={listed.length === 0}
        {row}
    />
</div>

<style>
@layer components {
    .notification-accounts {
        /* The list's texts and notices start under the avatars, not in from a sheet's edge. */
        --post-inset: 0;

        padding-block-start: var(--space-1);
    }

    .notification-accounts :global(.paged-list-view__list) {
        display: grid;
        /* Room for a focus ring between two people. */
        gap: var(--space-2);
        margin: 0 0 var(--space-2);
    }

    .notification-accounts :global(.list-frame__message) {
        padding-block: 0;
    }

    .notification-accounts :global(.list-more) {
        justify-content: flex-start;
        padding-block: 0;
        border-top: 0;
    }

    .notification-accounts :global(.list-frame__error) {
        border-top: 0;
    }

    /* The name's link covers the item, so it is at least as tall as a target. */
    .notification-accounts__item {
        --avatar-size: var(--size-avatar-sm);
        --cover-ring-offset: var(--focus-offset);

        position: relative;
        display: flex;
        align-items: center;
        gap: var(--space-3);
        min-height: var(--size-target);
        border-top: 0;
    }
}
</style>
