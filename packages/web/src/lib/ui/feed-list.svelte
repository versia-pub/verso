<script module lang="ts">
export type FeedListText = {
    /** Says the list is out of date. */
    stale: string;
    /** Says a page couldn't be loaded. */
    error: string;
    /** The label of the button that loads older items. */
    more: string;
    /** The label of the pill that shows what came in, from how many. */
    incoming: (count: number) => string;
};
</script>

<script lang="ts">
import { afterNavigate } from "$app/navigation";
import { navigating } from "$app/state";
import { type Snippet, untrack } from "svelte";
import { fade } from "svelte/transition";
import { prefersReducedMotion } from "svelte/motion";
import type { FeedState } from "../store/state.svelte.ts";
import { FeedWindow, provideFeedWindow } from "./feed-window.svelte.ts";
import { keepFocus } from "./keep-focus.ts";
import ListFooter from "./list-footer.svelte";
import ListNotice from "./list-notice.svelte";
import { EXIT, motionMs } from "./motion.ts";
import { TOP } from "./scrollers.ts";

type Props = {
    feed: FeedState;
    text: FeedListText;
    /** The element that scrolls the list, when it isn't the page. */
    scroller?: HTMLElement;
    /** Whether older items can be loaded, which is `false` for a list that shows only a few. */
    paged?: boolean;
    /** Called with the ids of what a live update brought, as they are shown. */
    onreveal?: (ids: readonly string[]) => void;
    /** Shows the skeleton in place of the list while true. */
    waiting?: boolean;
    /** Whether there are rows besides the feed's, so the list shows even when the feed has none. */
    extraRows?: boolean;
    /** The list, for focus. */
    list?: HTMLElement;
    /** What shows when the list is empty, for focus. */
    emptyElement?: HTMLElement;
    /** Whether the top of the list is in view. */
    atTop?: boolean;
    /** Shown while the first page loads, with its own text for a screen reader. */
    skeleton: Snippet;
    /** What an empty list says. */
    empty: Snippet;
    /** What ends the list, in place of "You're all caught up.", and shows under an empty list. */
    end?: Snippet;
    /** The rows, as list items. */
    children: Snippet;
};

let {
    feed,
    text,
    scroller,
    paged = true,
    onreveal,
    waiting = false,
    extraRows = false,
    list = $bindable(),
    emptyElement = $bindable(),
    atTop = $bindable(false),
    skeleton,
    empty: emptyContent,
    end,
    children,
}: Props = $props();

const feedWindow = new FeedWindow(() => feed, () => scroller);
provideFeedWindow(feedWindow);

let loadingElement = $state<HTMLElement>();
let footer = $state<HTMLElement>();
let asked = $state(false);
let scrollY = $state(0);
let scrollTop = $state(0);
let settled = $state(false);

const isEmpty = $derived(feed.ids.length === 0);
// Whether every post shown was removed while the server may have older ones.
const emptied = $derived(
    isEmpty && paged && feed.loaded && !feed.done && !feed.stale && !feed.cached,
);
const firstLoad = $derived(
    feed.error === undefined &&
        (waiting || emptied || (isEmpty && !feed.loaded && (feed.loading || !asked))),
);
const retry = $derived(isEmpty || feed.stale ? () => feed.loadNewest() : () => feed.loadOlder());
// Older pages load by themselves only once the server has answered for what is shown.
const more = $derived(
    !feed.done && !feed.loading && !feed.stale && !feed.cached && feed.error === undefined,
);
$effect(() => {
    if (emptied && more) untrack(() => void feed.loadOlder());
});

// Nothing moves under the viewer when the list is empty or they're at the top, so they go straight in.
const straightIn = $derived(isEmpty || (scroller ? scrollTop : scrollY) <= TOP);

// Loads the newest page once, if it never was. A feed can hold just a post the viewer made, and a
// saved one is refreshed by what shows it.
$effect(() => {
    untrack(() => {
        if ((isEmpty || !feed.settled) && !feed.loading && !feed.cached) void feed.loadNewest();
        asked = true;
    });
});

$effect(() => {
    if (scroller === undefined) return;

    const element = scroller;
    const update = () => (scrollTop = element.scrollTop);
    update();
    element.addEventListener("scroll", update, { passive: true });

    return () => element.removeEventListener("scroll", update);
});

// Kit restores the scroll only after mounting the page, so until then the feed would seem to be at
// the top and let held posts in above where the viewer was.
$effect(() => {
    let mounted = true;
    const settle = () => {
        if (!mounted) return;

        scrollY = globalThis.scrollY;
        settled = true;
    };

    const restored = untrack(() => navigating.complete);
    if (restored === null) settle();
    else restored.then(settle, settle);

    return () => {
        mounted = false;
    };
});

$effect(() => feedWindow.listen());

// A row kept across a change of feed has no height in the new one, so it has to show.
$effect(() => {
    void feed;
    untrack(() => feedWindow.update());
});

// Kit restores the scroll position before this, and the travel transition looks up its post after.
afterNavigate(() => feedWindow.update());

// Where focus goes from the part that had it, like Retry, to the part that takes its place.
const focusTarget = (): HTMLElement | undefined =>
    list ?? emptyElement ?? loadingElement ?? footer?.querySelector("button") ?? undefined;

const reveal = (): void => {
    onreveal?.(feed.incoming);
    feed.showIncoming();
};

$effect(() => {
    if (feed.incoming.length > 0 && straightIn && settled && !firstLoad) reveal();
});

const showIncoming = (): void => {
    reveal();
    (scroller ?? window).scrollTo({
        top: 0,
        behavior: prefersReducedMotion.current ? "auto" : "smooth",
    });
};

const watchTop = (element: HTMLElement) => {
    const observer = new IntersectionObserver((entries) => {
        atTop = entries[entries.length - 1].isIntersecting;
    });
    observer.observe(element);

    return () => observer.disconnect();
};
</script>

<svelte:window bind:scrollY />

<!-- Not busy on the first load, which would hold back the skeleton's announcement. -->
<div class="feed-list" aria-busy={!firstLoad && (feed.loading || waiting)}>
    <div class="feed-list__incoming" aria-live="polite">
        {#if feed.incoming.length > 0 && !straightIn}
            <button
                type="button"
                class="feed-list__pill"
                out:fade={{ duration: motionMs(EXIT) }}
                {@attach keepFocus(() => list)}
                onclick={showIncoming}
            >
                {text.incoming(feed.incoming.length)}
            </button>
        {/if}
    </div>

    {#if feed.stale}
        <div class="feed-list__stale">
            <ListNotice message={text.stale} action="Reload" onaction={() => feed.loadNewest()} />
        </div>
    {/if}

    <div class="feed-list__top" {@attach watchTop}></div>

    {#if extraRows || (!isEmpty && !firstLoad)}
        <ol class="feed-list__list" tabindex="-1" bind:this={list}>
            {@render children()}
        </ol>
    {:else if !firstLoad && feed.error === undefined}
        <div class="feed-list__empty" tabindex="-1" bind:this={emptyElement}>
            {@render emptyContent()}
            {#if end}<p class="feed-list__message feed-list__message--end">{@render end()}</p>{/if}
        </div>
    {/if}
    {#if firstLoad}
        <div
            class="feed-list__loading"
            tabindex="-1"
            bind:this={loadingElement}
            {@attach keepFocus(focusTarget)}
        >
            {@render skeleton()}
        </div>
    {/if}

    {#if feed.error !== undefined || (!isEmpty && paged && !firstLoad)}
        <div bind:this={footer} {@attach keepFocus(focusTarget)}>
        <ListFooter
            error={feed.error === undefined ? undefined : text.error}
            onretry={retry}
            done={feed.done}
            loading={feed.loading}
            onload={() => void feed.loadOlder()}
            label={text.more}
            watch={more}
            {end}
        />
        </div>
    {/if}
</div>

<style>
@layer components {
    .feed-list {
        --feed-list-top: var(--space-4);
    }

    .feed-list__incoming {
        position: sticky;
        top: var(--feed-list-top);
        z-index: 2;
        display: flex;
        justify-content: center;
        height: 0;
    }

    .feed-list__pill {
        min-height: var(--size-target);
        padding: 0 var(--space-4);
        border: 0;
        border-radius: var(--radius-pill);
        background: var(--accent);
        box-shadow: var(--shadow-pop);
        color: var(--on-accent);
        font-weight: 600;
        cursor: pointer;
        transition:
            opacity var(--duration-base) var(--ease-out),
            translate var(--duration-spring) var(--ease-spring),
            scale var(--duration-spring) var(--ease-spring);

        &:not(:disabled):active {
            scale: var(--scale-press);
            transition-duration: var(--duration-press);
            transition-timing-function: var(--ease-out);
        }

        @starting-style {
            opacity: 0;
            translate: 0 0.5rem;
            scale: 0.9;
        }
    }

    /* In a column, an empty list fills it and centres what it says. */
    .feed-list:has(> .feed-list__empty),
    .feed-list__empty {
        display: flex;
        flex: 1 0 auto;
        flex-direction: column;
    }

    .feed-list__empty {
        justify-content: center;
    }

    .feed-list__top {
        height: 0;
    }

    .feed-list__stale {
        padding-inline: var(--post-inset);
    }

    /* Inset, so the panel's scroll box doesn't clip the ring after focus lands here. */
    .feed-list__empty:focus-visible,
    .feed-list__loading:focus-visible {
        outline-offset: calc(-1 * var(--focus-width));
    }

    .feed-list__list {
        margin: 0;
        padding: 0;
        list-style: none;
        transition: opacity var(--duration-base) var(--ease-out);

        @starting-style {
            opacity: 0;
        }
    }

    .feed-list__message {
        margin: 0;
        padding: var(--space-4) var(--post-inset);
        color: var(--muted);
    }

    .feed-list__message--end {
        padding-block-start: 0;
        text-align: center;
    }

    @media (width < 43.75em) {
        .feed-list {
            --feed-list-top: calc(var(--size-top-bar) + var(--space-2));
        }
    }
}
</style>
