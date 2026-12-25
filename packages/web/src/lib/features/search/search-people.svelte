<script lang="ts">
import { useApp } from "../../ui/app-context.ts";
import EmptyState from "../../ui/empty-state.svelte";
import PeopleList from "../profile/people-list.svelte";
import ProfilePerson from "../profile/profile-person.svelte";
import { needsLogin } from "./access.ts";
import { noPeople } from "./empty.ts";
import { lookupOf } from "./query.ts";
import type { SearchResults } from "./results.svelte.ts";
import SearchLoginPrompt from "./search-login-prompt.svelte";
import SearchLooking from "./search-looking.svelte";
import SearchSkeleton from "./search-skeleton.svelte";

type Props = {
    results: SearchResults;
    /** The query as typed. */
    q: string;
};

let { results, q }: Props = $props();

const app = useApp();

const lookup = $derived(lookupOf(results.found, app.session.signedIn));
// An account the store already has at the address shows while its server is asked.
const known = $derived(lookup && app.store?.accountByAcct(lookup.q));
</script>

{#snippet skeleton()}
    {#if known === undefined}
        <SearchSkeleton lookingOn={lookup?.host} />
    {:else}
        <div class="search-people__known">
    <ProfilePerson account={known} />
</div>
        {#if lookup !== undefined}<SearchLooking host={lookup.host} />{/if}
    {/if}
{/snippet}

{#snippet empty()}
    {#if needsLogin(results.found.kind, app.session.signedIn)}
        <SearchLoginPrompt />
    {:else}
        <EmptyState {...noPeople(q, results.found, app.session.signedIn)} />
    {/if}
{/snippet}

{#snippet end()}
    No more results.
{/snippet}

<PeopleList
    list={results.people}
    label="People"
    text={{ error: "Couldn't load people.", more: "Load more" }}
    {skeleton}
    {empty}
    end={results.people.ids.length > 0 ? end : undefined}
/>

<style>
@layer components {
    .search-people__known {
        border-top: 1px solid var(--border);
    }
}
</style>
