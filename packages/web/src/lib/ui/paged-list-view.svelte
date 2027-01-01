<script module lang="ts">
export type PagedListText = {
    /** Shown while the first page loads, unless the view has a skeleton. */
    loading?: string;
    /** What the list holds, like "people", to say it couldn't be loaded. */
    what: string;
    /** The label of the button that loads more. */
    more: string;
};

/** What the view reads of a list that loads page by page. */
export type PagedListState = {
    readonly loading: boolean;
    /** Whether there is no more to load. */
    readonly done: boolean;
    /** The message of the last failed load, or `undefined` when none failed. */
    readonly error: string | undefined;
    /** Gets the next page, or the first. */
    loadMore(): Promise<void>;
};
</script>

<script lang="ts" generics="T extends string | { readonly id: string }">
import { type Snippet, untrack } from "svelte";
import ListFrame from "./list-frame.svelte";

/** What shows while the first page loads: the text's line, or a skeleton with its own label. */
type Loading =
    | { text: PagedListText & { loading: string }; skeleton?: undefined }
    | { text: PagedListText; skeleton: Snippet };

type Props = Loading & {
    state: PagedListState;
    /** The rows, which are ids or objects with an `id`. */
    items: readonly T[];
    /** The accessible name of the list. */
    label?: string;
    /** Whether more can be loaded, which is `false` for a list that shows only some. */
    paged?: boolean;
    /** Whether coming near the end loads the next page by itself. */
    watch?: boolean;
    /** Whether the first page loads by itself, and again whenever the rows run out with more to get. */
    autoload?: boolean;
    /** The list, for focus. */
    list?: HTMLElement;
    /** What shows when there are no rows, for focus. */
    emptyElement?: HTMLElement;
    /** Shows above the rows. */
    before?: Snippet;
    /** One row, as a list item. */
    row: Snippet<[T]>;
    /** What an empty list says. */
    empty?: Snippet;
    /** What ends the list, in place of "You're all caught up.", and shows under an empty list. */
    end?: string | Snippet;
};

let {
    state: source,
    items,
    text,
    skeleton,
    label,
    paged = true,
    watch = true,
    autoload = false,
    list = $bindable(),
    emptyElement = $bindable(),
    before,
    row,
    empty: emptyContent,
    end,
}: Props = $props();

const isEmpty = $derived(items.length === 0);
const firstLoad = $derived(isEmpty && !source.done && source.error === undefined);
const more = $derived(!source.done && !source.loading && source.error === undefined);

const loadMore = (): void => void source.loadMore();

// An error stops it until Retry.
$effect(() => {
    if (autoload && isEmpty && more) untrack(loadMore);
});
</script>

<ListFrame
    {firstLoad}
    loadingContent={skeleton ?? text.loading}
    showList={!isEmpty}
    showFooter={!isEmpty && paged}
    loading={source.loading}
    error={source.error === undefined
    ? undefined
    : `Couldn’t load ${isEmpty ? "" : "more "}${text.what}.`}
    onretry={() => source.loadMore()}
    done={source.done}
    onload={loadMore}
    label={text.more}
    watch={watch && more}
    {end}
    empty={emptyContent}
    {list}
    bind:emptyElement
>
    {@render before?.()}
    <ul class="paged-list-view__list rows" aria-label={label} tabindex="-1" bind:this={list}>
        {#each items as item (typeof item === "string" ? item : item.id)}
            {@render row(item)}
        {/each}
    </ul>
</ListFrame>
