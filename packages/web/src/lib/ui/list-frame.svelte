<script lang="ts">
import { type Snippet, tick } from "svelte";
import ErrorState from "./error-state.svelte";
import { focusOn, keepFocus } from "./keep-focus.ts";
import ListMore from "./list-more.svelte";

type Props = {
    /** Whether to show `loadingContent` while the first page loads. */
    firstLoad: boolean;
    /** A line of text, or a skeleton with its own label. */
    loadingContent?: string | Snippet;
    /** Whether the list shows. */
    showList: boolean;
    /** Whether the end text or Load more shows. An error always does. */
    showFooter: boolean;
    loading: boolean;
    /** Says a page couldn't be loaded, or is `undefined` when none failed. */
    error: string | undefined;
    /** Loads again, and resolves once that has ended. */
    onretry: () => Promise<void>;
    done: boolean;
    /** Whether an error is one row even without the list, as other things show beside it. */
    line?: boolean;
    /** Gets the next page. */
    onload: () => void;
    /** The label of the Load more button. */
    label: string;
    /** Whether coming near the end loads the next page by itself. */
    watch: boolean;
    /** What ends the list, in place of "You're all caught up.", and shows under an empty list. */
    end?: string | Snippet;
    /** What an empty list says. */
    empty?: Snippet;
    above?: Snippet;
    /** The list. */
    children: Snippet;
    /** The element of `children`, for focus. */
    list: HTMLElement | undefined;
    /** The empty or loading part, whichever shows, for focus. */
    emptyElement?: HTMLElement;
};

let {
    firstLoad,
    loadingContent,
    showList,
    showFooter,
    loading,
    error,
    onretry,
    done,
    line = false,
    onload,
    label,
    watch,
    end,
    empty,
    above,
    children,
    list,
    emptyElement = $bindable(),
}: Props = $props();

let footer = $state<HTMLElement>();

const asLine = $derived(line || showList);

// Where focus goes from the part that had it, like Retry, to the part that takes its place.
const focusTarget = (): HTMLElement | undefined =>
    list ?? emptyElement ?? footer?.querySelector("button") ?? undefined;

// From one part of the footer to the next, focus stays in the footer, even with a list.
const footerTarget = (): HTMLElement | undefined =>
    footer?.querySelector<HTMLElement>("button, a, .list-frame__end") ?? undefined;

/** Loads again, and moves focus to the first row that came in, as the footer is below them all. */
const retry = async (): Promise<void> => {
    const last = showList ? list?.lastElementChild : undefined;
    await onretry();
    await tick();

    let first = last?.isConnected ? last.nextElementSibling : undefined;
    // A heading's item only names the rows after it.
    while (first?.matches("[data-heading]")) first = first.nextElementSibling;
    if (first instanceof HTMLElement && footer?.contains(document.activeElement)) focusOn(first);
};
</script>

{#snippet content(value: string | Snippet)}
    {#if typeof value === "string"}{value}{:else}{@render value()}{/if}
{/snippet}

<!-- Not busy on the first load, which would hold back the skeleton's announcement. -->
<div class="list-frame" aria-busy={!firstLoad && loading}>
    {@render above?.()}

    {#if showList}
        {@render children()}
    {:else if !firstLoad && error === undefined}
        <div class="list-frame__empty" tabindex="-1" bind:this={emptyElement}>
            {@render empty?.()}
            {#if end}
                <p class="list-frame__message list-frame__message--end">{@render content(end)}</p>
            {/if}
        </div>
    {/if}
    {#if firstLoad}
        <div
            class="list-frame__loading"
            tabindex="-1"
            bind:this={emptyElement}
            {@attach keepFocus(focusTarget)}
        >
            {#if typeof loadingContent === "string"}
                <p class="list-frame__message">{loadingContent}</p>
            {:else}
                {@render loadingContent?.()}
            {/if}
        </div>
    {/if}

    {#if error !== undefined || showFooter}
        <div
            class={[error !== undefined && !asLine && "list-frame__failed"]}
            bind:this={footer}
            {@attach keepFocus(focusTarget)}
        >
            {#if error !== undefined}
                <ErrorState
                    class={asLine ? "list-frame__error" : undefined}
                    line={asLine}
                    message={error}
                    onretry={() => void retry()}
                    {@attach keepFocus(footerTarget)}
                />
            {:else if done}
                <p class="list-frame__end" tabindex="-1" {@attach keepFocus(footerTarget)}>
                    {@render content(end ?? "You’re all caught up.")}
                </p>
            {:else}
                <div {@attach keepFocus(footerTarget)}>
                    <ListMore {onload} {loading} {label} {watch} />
                </div>
            {/if}
        </div>
    {/if}
</div>

<style>
@layer components {
    /* In a column, an empty or failed list fills it and centres what it says. */
    .list-frame:has(> .list-frame__empty, > .list-frame__failed),
    .list-frame__empty,
    .list-frame__failed {
        display: flex;
        flex: 1 0 auto;
        flex-direction: column;
    }

    .list-frame__empty {
        justify-content: center;
    }

    :global(.list-frame__error) {
        border-top: var(--line) solid var(--border);
    }

    /* Inset, as the panel's scroll box or a phone's edges would clip the ring. */
    .list-frame > :global([tabindex="-1"]:focus-visible),
    .list-frame__end:focus-visible {
        outline-offset: calc(-1 * var(--focus-width));
    }

    .list-frame__message {
        margin: 0;
        padding: var(--space-4) var(--post-inset);
        color: var(--muted);
    }

    .list-frame__message--end {
        padding-block-start: 0;
        text-align: center;
    }

    .list-frame__end {
        margin: 0;
        padding: var(--space-5) var(--post-inset) var(--space-2);
        border-top: var(--line) solid var(--border);
        color: var(--muted);
        text-align: center;
    }
}
</style>
