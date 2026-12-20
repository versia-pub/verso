<script module lang="ts">
export type PagedListText = {
    /** Shown while the first page loads. */
    loading: string;
    /** Says a page couldn't be loaded. */
    error: string;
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
import { keepFocus } from "./keep-focus.ts";
import ListFooter from "./list-footer.svelte";

type Props = {
    state: PagedListState;
    /** The rows, which are ids or objects with an `id`. */
    items: readonly T[];
    text: PagedListText;
    /** The accessible name of the list. */
    label?: string;
    /** Whether more can be loaded, which is `false` for a list that shows only some. */
    paged?: boolean;
    /** Whether coming near the end loads the next page by itself. */
    watch?: boolean;
    /** Whether the first page loads by itself, and again whenever the rows run out with more to get. */
    autoload?: boolean;
    /** The inline padding of the error notice. */
    noticeInset?: string;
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
    end?: Snippet;
};

let {
    state: source,
    items,
    text,
    label,
    paged = true,
    watch = true,
    autoload = false,
    noticeInset,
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

// An error stops it until Retry.
$effect(() => {
    if (autoload && isEmpty && more) untrack(() => void source.loadMore());
});
</script>

<div class="paged-list-view" aria-busy={source.loading}>
    {#if firstLoad}
        <p class="paged-list-view__message" tabindex="-1" bind:this={emptyElement}>{text.loading}</p>
    {:else if isEmpty && source.error === undefined}
        <div class="paged-list-view__empty" tabindex="-1" bind:this={emptyElement}>
            {@render emptyContent?.()}
            {#if end}<p class="paged-list-view__message paged-list-view__message--end">{@render end()}</p>{/if}
        </div>
    {:else if !isEmpty}
        {@render before?.()}
        <ul class="paged-list-view__list" aria-label={label} tabindex="-1" bind:this={list}>
            {#each items as item (typeof item === "string" ? item : item.id)}
                {@render row(item)}
            {/each}
        </ul>
    {/if}

    {#if source.error !== undefined || (!isEmpty && paged)}
        <!-- A list that stops paging drops its footer, so focus in it moves to the list. -->
        <div {@attach keepFocus(() => list)}>
        <ListFooter
            error={source.error === undefined ? undefined : text.error}
            onretry={() => void source.loadMore()}
            done={source.done}
            loading={source.loading}
            onload={() => void source.loadMore()}
            label={text.more}
            watch={watch && more}
            {end}
            bind:endElement={emptyElement}
            {noticeInset}
        />
        </div>
    {/if}
</div>

<style>
@layer components {
    /* Inset, so the panel's scroll box doesn't clip the ring after focus lands here. */
    .paged-list-view__list:focus-visible,
    .paged-list-view__empty:focus-visible {
        outline-offset: -3px;
    }

    .paged-list-view__message {
        margin: 0;
        padding: var(--paged-list-message-padding, 0);
        color: var(--muted);
    }

    .paged-list-view__message--end {
        margin-block-start: var(--space-2);
        padding-block-start: 0;
    }
}
</style>
