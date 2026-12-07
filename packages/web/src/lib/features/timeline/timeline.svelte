<script lang="ts">
import { tick, untrack } from "svelte";
import { prefersReducedMotion } from "svelte/motion";
import type { Status as ApiStatus } from "../../api/mod.ts";
import { actionTarget, type StatusAction, type StatusActions } from "../../store/actions.ts";
import type { FeedState, StoreState } from "../../store/state.svelte.ts";
import Button from "../../ui/button.svelte";
import { actionError, newPostsLabel } from "../../ui/status/labels.ts";
import Status from "../../ui/status/status.svelte";

type Props = {
    feed: FeedState;
    /** Where the feed's ids are looked up. */
    store: StoreState;
    /** The instance's domain, for the handle of a local account. */
    domain: string;
    /** Makes the favourite, boost and bookmark buttons work. They are off without it. */
    actions?: StatusActions;
    /** Shows a message when one of those fails. */
    toast: (message: string) => void;
    /** What an empty feed says. */
    emptyText?: string;
};

/** How far before the end of the list the next page starts to load, in pixels. */
const PRELOAD = 600;
/** How often the ages of the statuses are updated. */
const TICK = 60_000;
/** How near the top of the page counts as at the top, in pixels. */
const TOP = 8;

let {
    feed,
    store,
    domain,
    actions,
    toast,
    emptyText = "Nothing here yet. Posts from people you follow will show up.",
}: Props = $props();

let asked = $state(false);
let sentinel = $state<HTMLElement>();
let list = $state<HTMLElement>();
let now = $state(new Date());
let scrollY = $state(0);

const statuses = $derived(feed.ids.flatMap((id) => store.status(id) ?? []));
const empty = $derived(feed.ids.length === 0);
const firstLoad = $derived(empty && (feed.loading || !asked));
const retry = $derived(empty || feed.stale ? () => feed.loadNewest() : () => feed.loadOlder());
const more = $derived(!feed.done && !feed.loading && !feed.stale && feed.error === undefined);

// Loads the newest page once, if nothing has been loaded yet.
$effect(() => {
    untrack(() => {
        if (feed.ids.length === 0 && !feed.loading) void feed.loadNewest();
        asked = true;
    });
});

// Nothing moves under the viewer when the list is empty or they're at the top, so posts go straight in.
$effect(() => {
    if (feed.incoming.length > 0 && (empty || scrollY <= TOP)) feed.showIncoming();
});

$effect(() => {
    const timer = setInterval(() => (now = new Date()), TICK);

    return () => clearInterval(timer);
});

// A new observer reports whether the sentinel is on screen, so a page that doesn't fill it asks again.
$effect(() => {
    if (sentinel === undefined || empty || !more) return;

    const observer = new IntersectionObserver((entries) => {
        if (entries.some(({ isIntersecting }) => isIntersecting)) void feed.loadOlder();
    }, { rootMargin: `0px 0px ${PRELOAD}px 0px` });
    observer.observe(sentinel);

    return () => observer.disconnect();
});

// Acts on the status a boost shows, and tells the viewer if the server refused.
const toggle = (status: ApiStatus, action: StatusAction): void => {
    const { id, wasOn } = actionTarget(status, action);

    actions?.toggle(id, action).catch(() => toast(actionError(action, wasOn)));
};

const showIncoming = async (): Promise<void> => {
    feed.showIncoming();
    window.scrollTo({ top: 0, behavior: prefersReducedMotion.current ? "auto" : "smooth" });

    // The pill is gone by then, so focus would fall to the page.
    await tick();
    list?.focus({ preventScroll: true });
};
</script>

<svelte:window bind:scrollY />

<div class="timeline" aria-busy={feed.loading}>
    <div class="timeline__incoming" aria-live="polite">
        {#if feed.incoming.length > 0}
            <button type="button" class="timeline__pill" onclick={() => void showIncoming()}>
                {newPostsLabel(feed.incoming.length)}
            </button>
        {/if}
    </div>

    {#if feed.stale}
        <div class="timeline__notice">
            <p class="timeline__message">This timeline is out of date.</p>
            <Button variant="soft" onclick={() => feed.loadNewest()}>Reload</Button>
        </div>
    {/if}

    {#if firstLoad}
        <p class="timeline__message">Loading posts…</p>
    {:else if empty && feed.error === undefined}
        <p class="timeline__message">{emptyText}</p>
    {:else if !empty}
        <ol class="timeline__list" tabindex="-1" bind:this={list}>
            {#each statuses as status (status.id)}
                <li class="timeline__item">
                    <Status
                        {status}
                        {domain}
                        {now}
                        onfavourite={actions && (() => toggle(status, "favourite"))}
                        onboost={actions && (() => toggle(status, "boost"))}
                        onbookmark={actions && (() => toggle(status, "bookmark"))}
                    />
                </li>
            {/each}
        </ol>
    {/if}

    {#if feed.error !== undefined}
        <div class="timeline__notice" role="alert">
            <p class="timeline__message">Couldn't load posts: {feed.error}</p>
            <Button variant="soft" onclick={retry}>Retry</Button>
        </div>
    {:else if !empty}
        {#if feed.done}
            <p class="timeline__end">You're all caught up</p>
        {:else}
            <div class="timeline__more">
                <div class="timeline__sentinel" bind:this={sentinel}></div>
                <Button variant="soft" onclick={() => feed.loadOlder()}>
                    {feed.loading ? "Loading…" : "Load older posts"}
                </Button>
            </div>
        {/if}
    {/if}
</div>

<style>
@layer components {
    .timeline {
        --timeline-top: var(--space-4);
        /* Lets the dividers run to the edges of the sheet, past its padding. */
        --timeline-bleed: calc(-1 * var(--space-5));
    }

    .timeline__incoming {
        position: sticky;
        top: var(--timeline-top);
        z-index: 2;
        display: flex;
        justify-content: center;
        height: 0;
    }

    .timeline__pill {
        min-height: var(--size-target);
        padding: 0 var(--space-4);
        border: 0;
        border-radius: var(--radius-pill);
        background: var(--accent);
        box-shadow: var(--shadow-pop);
        color: var(--on-accent);
        font-weight: 700;
        cursor: pointer;
    }

    .timeline__list {
        margin: 0 var(--timeline-bleed);
        padding: 0;
        list-style: none;
    }

    .timeline__item {
        border-top: 1px solid var(--border);
    }

    .timeline__notice {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        margin-block: var(--space-2);
        padding: var(--space-3) var(--space-4);
        border-radius: var(--radius-md);
        background: var(--soft);
    }

    .timeline__message {
        margin: 0;
        color: var(--muted);
    }

    .timeline__notice .timeline__message {
        color: var(--text);
    }

    .timeline__more {
        display: flex;
        margin-inline: var(--timeline-bleed);
        justify-content: center;
        padding-block: var(--space-4);
        border-top: 1px solid var(--border);
    }

    .timeline__end {
        margin: 0 var(--timeline-bleed);
        padding-block: var(--space-5) var(--space-2);
        border-top: 1px solid var(--border);
        color: var(--muted);
        text-align: center;
    }

    @media (max-width: 699.98px) {
        .timeline {
            --timeline-top: calc(var(--size-top-bar) + var(--space-2));
        }
    }
}
</style>
