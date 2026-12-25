<script lang="ts">
import { untrack } from "svelte";
import { SvelteSet } from "svelte/reactivity";
import { announce } from "../../ui/announce.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import Chip from "../../ui/chip.svelte";
import EmptyState from "../../ui/empty-state.svelte";
import { failedEmpty } from "../../ui/empty.ts";
import { keepFocus } from "../../ui/keep-focus.ts";
import ListNotice from "../../ui/list-notice.svelte";
import ProfilePerson from "../profile/profile-person.svelte";
import RelationshipsNotice from "../profile/relationships-notice.svelte";
import Timeline from "../timeline/timeline.svelte";
import { needsLogin } from "./access.ts";
import { noMatch, nothingFound } from "./empty.ts";
import { lookupOf, tagHref } from "./query.ts";
import type { SearchResults } from "./results.svelte.ts";
import SearchLoginPrompt from "./search-login-prompt.svelte";
import SearchLooking from "./search-looking.svelte";
import SearchRefused from "./search-refused.svelte";
import SearchSkeleton from "./search-skeleton.svelte";

/** How many people All shows. */
const PEOPLE = 3;

type Kind = "people" | "tags";

type Props = {
    results: SearchResults;
    /** The query as typed. */
    q: string;
};

let { results, q }: Props = $props();

const app = useApp();

let root = $state<HTMLElement>();
const retrying = new SvelteSet<Kind>();

// Stays true once it has been, so that retrying one kind doesn't bring the skeleton back.
let seen = false;
const ready = $derived(seen ||= results.ready);

const lookup = $derived(lookupOf(results.found, app.session.signedIn));
// An account the store already has at the address shows while its server is asked.
const known = $derived(lookup && app.store?.accountByAcct(lookup.q));
const lookingOn = $derived(
    results.people.ids.length === 0 && !results.people.done &&
        results.people.error === undefined
        ? lookup?.host
        : undefined,
);

const people = $derived.by(() => {
    const { ids } = results.people;
    const shown = ids.length === 0 && known !== undefined ? [known.id] : ids.slice(0, PEOPLE);

    return shown.flatMap((id) => app.store?.account(id) ?? []);
});
const tags = $derived(results.tags.items);
const peopleFailed = $derived(people.length === 0 && results.people.error !== undefined);
const tagsFailed = $derived(tags.length === 0 && results.tags.error !== undefined);
const posts = $derived(results.posts);
const noPosts = $derived(
    posts !== undefined && posts.loaded && posts.done && posts.ids.length === 0 &&
        posts.error === undefined,
);

// Results that were there as the tab opened aren't news.
let quiet = untrack(() => results.settled);
$effect(() => {
    if (!results.settled) quiet = false;
    else if (!quiet) untrack(() => announce(results.outcomeText));
});

const retry = async (kind: Kind): Promise<void> => {
    retrying.add(kind);
    await results[kind].loadMore();
    retrying.delete(kind);
};

const retryAll = (): void => {
    void retry("people");
    void retry("tags");
    void results.openPosts();
};

/** Shows the first line of chips again, which tabbing to a hidden chip scrolls away. */
const resetTags = (event: FocusEvent & { readonly currentTarget: HTMLElement }): void => {
    const { currentTarget, relatedTarget } = event;
    if (!(relatedTarget instanceof Node && currentTarget.contains(relatedTarget))) {
        currentTarget.scrollTop = 0;
    }
};
</script>

{#snippet notice(kind: Kind, message: string)}
    <div class="search-all__notice" {@attach keepFocus(() => root)}>
    <ListNotice
        {message}
        action="Retry"
        onaction={() => void retry(kind)}
        busy={retrying.has(kind)}
        alert
    />
</div>
{/snippet}

{#snippet end()}
    No more results.
{/snippet}

<div class="search-all" tabindex="-1" bind:this={root}>
    {#if !ready && known === undefined}
        <SearchSkeleton {lookingOn} />
    {:else if results.refused !== undefined && people.length === 0 && tags.length === 0}
        <SearchRefused message={results.refused} />
    {:else if results.failed}
        <div class="search-all__failed" {@attach keepFocus(() => root)}>
            <EmptyState {...failedEmpty("Couldn't search")}>
                <Button variant="soft" onclick={retryAll}>Retry</Button>
            </EmptyState>
        </div>
    {:else if results.empty && known === undefined}
        {#if needsLogin(results.found.kind, app.session.signedIn)}
            <SearchLoginPrompt />
        {:else}
            <EmptyState {...nothingFound(q, results.found, app.session.signedIn)} />
        {/if}
    {:else}
        {#if peopleFailed || retrying.has("people")}
            {@render notice("people", "Couldn't load people.")}
        {/if}
        <RelationshipsNotice list={results.people} next={root} />
        {#if people.length > 0}
            <ul class="search-all__people" aria-label="People">
                {#each people as account (account.id)}
                    <li class="search-all__person">
                        <ProfilePerson {account} />
                    </li>
                {/each}
            </ul>
        {/if}
        {#if ready}
            {#if tagsFailed || retrying.has("tags")}
                {@render notice("tags", "Couldn't load tags.")}
            {/if}
            {#if tags.length > 0}
                <ul class="search-all__tags" aria-label="Tags" onfocusout={resetTags}>
                    {#each tags as tag (tag.id)}
                        <li class="search-all__tag">
                            <Chip href={tagHref(tag.name)} size="medium">
                                <bdi class="search-all__tag-name">#{tag.name}</bdi>
                            </Chip>
                        </li>
                    {/each}
                </ul>
            {/if}
            {#if noPosts}
                <p class="search-all__no-posts">{results.refused ?? "No posts match."}</p>
            {:else if posts !== undefined}
                <section class="search-all__posts" aria-label="Posts">
                    <Timeline
                        feed={posts}
                        empty={noMatch("posts", q)}
                        end={posts.ids.length > 0 ? end : undefined}
                    />
                </section>
            {/if}
        {:else if lookingOn !== undefined}
            <SearchLooking host={lookingOn} />
        {/if}
    {/if}
</div>

<style>
@layer components {
    /* A column, so an empty state can fill the height that's left. */
    .search-all {
        display: flex;
        flex: 1 0 auto;
        flex-direction: column;
    }

    /* Focused only from script, after what had focus is gone. */
    .search-all:focus-visible {
        outline-offset: calc(-1 * var(--focus-width));
    }

    .search-all__failed {
        display: flex;
        flex: 1 0 auto;
        flex-direction: column;
    }

    .search-all__notice {
        padding-inline: var(--post-inset);
    }

    /* Each part ends with its line, which the next row's own top line lies on. */
    .search-all__people {
        margin: 0 0 -1px;
        padding: 0;
        border-bottom: 1px solid var(--border);
        list-style: none;
    }

    .search-all__person {
        border-top: 1px solid var(--border);
    }

    /* One line of chips: the ones that don't fit wrap out of sight, whole, and show on focus. */
    .search-all__tags {
        --search-all-chip: max(var(--size-target), 2.75rem);

        display: flex;
        flex-wrap: wrap;
        gap: var(--space-4) var(--space-2);
        overflow: hidden;
        block-size: var(--search-all-chip);
        margin: 0 0 -1px;
        padding: var(--space-2) var(--post-inset);
        border-block: 1px solid var(--border);
        list-style: none;
        box-sizing: content-box;
    }

    .search-all__tag {
        display: flex;
        min-width: 0;

        & :global(.chip) {
            block-size: var(--search-all-chip);
            padding-inline: var(--space-4);
            border: 1px solid var(--border);
            border-radius: var(--radius-pill);
            font-weight: 600;
        }
    }

    .search-all__tag-name {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .search-all__no-posts {
        margin: 0;
        padding: var(--space-4) var(--post-inset);
        border-top: 1px solid var(--border);
        color: var(--muted);
    }

    .search-all__posts {
        display: flex;
        flex: 1 0 auto;
        flex-direction: column;
    }
}
</style>
