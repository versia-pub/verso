<script lang="ts">
import Lock from "@lucide/svelte/icons/lock";
import Search from "@lucide/svelte/icons/search";
import { untrack } from "svelte";
import { goto } from "$app/navigation";
import { useApp } from "../../ui/app-context.ts";
import EmptyState from "../../ui/empty-state.svelte";
import { failedEmpty } from "../../ui/empty.ts";
import { keepFocus } from "../../ui/keep-focus.ts";
import LinkTabs from "../../ui/link-tabs.svelte";
import ListNotice from "../../ui/list-notice.svelte";
import LoginPrompt from "../../ui/login-prompt.svelte";
import TimelineSheet from "../timeline/timeline-sheet.svelte";
import Timeline from "../timeline/timeline.svelte";
import { searchAccess } from "./access.ts";
import { noMatch, quoted } from "./empty.ts";
import { searchHref, type SearchTab } from "./query.ts";
import SearchAll from "./search-all.svelte";
import SearchLine from "./search-line.svelte";
import SearchPeople from "./search-people.svelte";
import SearchRefused from "./search-refused.svelte";
import SearchSkeleton from "./search-skeleton.svelte";
import SearchTags from "./search-tags.svelte";

const TABS: readonly (readonly [SearchTab, string])[] = [
    ["all", "All"],
    ["people", "People"],
    ["posts", "Posts"],
    ["tags", "Tags"],
];

type Props = {
    /** What is searched for, trimmed. */
    q: string;
    tab: SearchTab;
};

let { q, tab }: Props = $props();

const app = useApp();

let body = $state<HTMLElement>();

const access = $derived(searchAccess(app));
const results = $derived(
    access === "ready" && q !== "" ? app.search.resultsFor(q) : undefined,
);
const tabs = $derived(TABS.map(([name, label]) => ({ href: searchHref(q, name), label })));
// A link is looked up whichever tab is open, and what it names takes the results' place.
const link = $derived(results?.link);
const linking = $derived(
    link !== undefined && (link.status !== "ready" || results?.linkPath !== undefined),
);
const linkHost = $derived(results?.found.kind === "link" ? results.found.host : undefined);
const path = $derived(results?.found.kind === "page" ? results.found.path : results?.linkPath);

// The field shows the page's query, unless it is being typed in. A change of account empties it.
$effect(() => {
    const shown = q;
    void app.search.accountId;

    untrack(() => {
        if (!app.search.open) app.search.show(shown);
    });
});

// Each tab starts only what it shows. The lists of people and tags load their own first page.
$effect(() => {
    const shown = results;
    const on = tab;
    if (shown === undefined || shown.found.kind === "page") return;

    untrack(() => {
        if (on === "all") void shown.load();
        else if (shown.link?.status === "idle") void shown.link.run();

        if (on === "all" || on === "posts") void shown.openPosts();
    });
});

$effect(() => {
    if (path !== undefined) void goto(path, { replaceState: true });
});
</script>

{#snippet end()}
    No more results.
{/snippet}

<TimelineSheet title={q === "" ? "Search" : `Results for ${quoted(q)}`}>
    {#snippet header()}
        <SearchLine />
    {/snippet}

    {#if access === "login"}
        <LoginPrompt title="Log in to search" />
    {:else if access === "forbidden"}
        <EmptyState icon={Lock} title="You can't search on this server" />
    {:else if access === "failed"}
        <EmptyState {...failedEmpty("Couldn't search")} />
    {:else if q === ""}
        <EmptyState
            icon={Search}
            title="Find people, posts and tags"
            hint="You can also paste an address or a link."
        />
    {:else}
        <div class="search-page__tabs">
            <LinkTabs label="Kinds of results" {tabs} current={searchHref(q, tab)} />
        </div>
        <div class="search-page__body" tabindex="-1" bind:this={body}>
            {#if results === undefined || results.found.kind === "page"}
                <SearchSkeleton />
            {:else if linking}
                {#if link?.status === "failed"}
                    <div class="search-page__notice" {@attach keepFocus(() => body)}>
                        <ListNotice
                            message="Couldn't look up that link."
                            action="Retry"
                            onaction={() => void link.run()}
                            alert
                        />
                    </div>
                {:else}
                    <SearchSkeleton lookingOn={linkHost} />
                {/if}
            {:else}
                {#key results}
                    {#if tab === "all"}
                        <SearchAll {results} {q} />
                    {:else if tab === "people"}
                        <SearchPeople {results} {q} />
                    {:else if tab === "tags"}
                        <SearchTags {results} {q} />
                    {:else if results.posts === undefined}
                        <LoginPrompt title="Log in to search posts" />
                    {:else if results.refused !== undefined}
                        <SearchRefused message={results.refused} />
                    {:else}
                        <Timeline
                            feed={results.posts}
                            empty={noMatch("posts", q)}
                            end={results.posts.ids.length > 0 ? end : undefined}
                        />
                    {/if}
                {/key}
            {/if}
        </div>
    {/if}
</TimelineSheet>

<style>
@layer components {
    /* Its line is the one the first row's own top line lies on. */
    .search-page__tabs {
        margin-block-end: -1px;
        padding-inline: var(--post-inset);
        border-bottom: 1px solid var(--border);
    }

    /* The labels are on the text's edge, so the tabs' fill hangs outside it. */
    .search-page__tabs > :global(.link-tabs) {
        margin-block-end: var(--space-2);
        margin-inline-start: calc(-1 * var(--tab-pad));
    }

    .search-page__body {
        /* A notice can sit above the first row, which then needs its line. */
        --first-divider: initial;

        display: flex;
        flex: 1 0 auto;
        flex-direction: column;
    }

    .search-page__body:focus-visible {
        outline-offset: calc(-1 * var(--focus-width));
    }

    .search-page__notice {
        padding-inline: var(--post-inset);
    }

    @media (width < 43.75em) {
        .search-page__tabs {
            padding-block-start: var(--space-1);
        }
    }
}
</style>
