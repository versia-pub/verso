<script lang="ts">
import type { Snippet } from "svelte";
import { useApp } from "../../ui/app-context.ts";
import PagedListView, { type PagedListText } from "../../ui/paged-list-view.svelte";
import type { FollowList } from "./follow-list.svelte.ts";
import ProfilePerson from "./profile-person.svelte";
import RelationshipsNotice from "./relationships-notice.svelte";

type Props =
    & {
        list: FollowList;
        /** The accessible name of the list. */
        label: string;
        /** What an empty list says. */
        empty: Snippet;
        /** What ends the list, in place of "You're all caught up.". */
        end?: Snippet;
    }
    & (
        | { text: PagedListText & { loading: string }; skeleton?: undefined }
        | { text: PagedListText; skeleton: Snippet }
    );

let { list: source, label, empty, end, ...loading }: Props = $props();

const app = useApp();

let people = $state<HTMLElement>();
</script>

{#snippet before()}
    <RelationshipsNotice list={source} next={people} />
{/snippet}

{#snippet row(personId: string)}
    {@const person = app.store?.account(personId)}
    {#if person !== undefined}
        <li class="people-list__item">
    <ProfilePerson account={person} />
</li>
    {/if}
{/snippet}

<PagedListView
    {...loading}
    state={source}
    items={source.ids}
    {label}
    autoload
    bind:list={people}
    {before}
    {row}
    {empty}
    {end}
/>

<style>
@layer components {
    .people-list__item {
        border-top: 1px solid var(--border);
    }
}
</style>
