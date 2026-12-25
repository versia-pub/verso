<script lang="ts">
import type { Tag } from "../../api/mod.ts";
import EmptyState from "../../ui/empty-state.svelte";
import PagedListView from "../../ui/paged-list-view.svelte";
import { noMatch } from "./empty.ts";
import type { SearchResults } from "./results.svelte.ts";
import TagRow from "./tag-row.svelte";
import { peakOf } from "./tag-week.ts";

type Props = {
    results: SearchResults;
    /** The query as typed. */
    q: string;
};

let { results, q }: Props = $props();

// One scale for every row's bars.
const peak = $derived(peakOf(results.tags.items));
</script>

{#snippet row(tag: Tag)}
    <li class="search-tags__item">
    <TagRow {tag} {peak} />
</li>
{/snippet}

{#snippet end()}
    No more results.
{/snippet}

{#snippet empty()}
    <EmptyState {...noMatch("tags", q)} />
{/snippet}

<PagedListView
    state={results.tags}
    items={results.tags.items}
    text={{ loading: "Searching…", error: "Couldn't load tags.", more: "Load more" }}
    label="Tags"
    autoload
    {row}
    {empty}
    end={results.tags.items.length > 0 ? end : undefined}
/>

<style>
@layer components {
    .search-tags__item {
        border-top: 1px solid var(--border);
    }
}
</style>
