<script lang="ts">
import { tick, untrack } from "svelte";
import { SvelteSet } from "svelte/reactivity";
import { fade } from "svelte/transition";
import { prefersReducedMotion } from "svelte/motion";
import type { Status as ApiStatus } from "../../api/mod.ts";
import type { StatusActions } from "../../store/actions.ts";
import type { StatusLookup } from "../../store/lookup.ts";
import type { FeedState, StoreState } from "../../store/state.svelte.ts";
import Button from "../../ui/button.svelte";
import { EXIT, motionMs } from "../../ui/motion.ts";
import { newPostsLabel } from "../../ui/status/labels.ts";
import { joinsAbove } from "../../ui/status/thread.ts";
import ThreadStatus from "../status/thread-status.svelte";

type Props = {
    feed: FeedState;
    /** Where the feed's ids are looked up. */
    store: StoreState;
    /** The instance's domain, for the handle of a local account. */
    domain: string;
    /** The instance's icon, shown beside the domain of a local account. */
    instanceIcon?: string;
    /** Makes the favourite, boost and bookmark buttons work. They are off without it. */
    actions?: StatusActions;
    /** Fetches the parents of replies. They aren't shown without it. */
    lookup?: StatusLookup;
    /** Called with the status a reply answers. The reply buttons are off without it. */
    onreply?: (status: ApiStatus) => void;
    /** Shows a message when one of those fails. */
    toast: (message: string) => void;
    /** The signed-in account's id, which lets a boost of the viewer's own post show. */
    viewerId?: string;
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
    instanceIcon,
    actions,
    lookup,
    onreply,
    toast,
    viewerId,
    emptyText = "Nothing here yet. Posts from people you follow will show up.",
}: Props = $props();

let asked = $state(false);
let sentinel = $state<HTMLElement>();
let list = $state<HTMLElement>();
let now = $state(new Date());
let scrollY = $state(0);
// The posts a live update revealed, which are the only ones that grow in.
const revealed = new SvelteSet<string>();

const statuses = $derived(feed.ids.flatMap((id) => store.status(id) ?? []));
const joins = $derived(joinsAbove(statuses));
const empty = $derived(feed.ids.length === 0);
const firstLoad = $derived(empty && (feed.loading || !asked));
const retry = $derived(empty || feed.stale ? () => feed.loadNewest() : () => feed.loadOlder());
const more = $derived(!feed.done && !feed.loading && !feed.stale && feed.error === undefined);
// Nothing moves under the viewer when the list is empty or they're at the top, so posts go straight in.
const straightIn = $derived(empty || scrollY <= TOP);

// Loads the newest page once, if nothing has been loaded yet.
$effect(() => {
    untrack(() => {
        if (feed.ids.length === 0 && !feed.loading) void feed.loadNewest();
        asked = true;
    });
});

// The transition that ends a grow-in. Without `interpolate-size`, height doesn't transition.
const grown = CSS.supports("interpolate-size", "allow-keywords") ? "height" : "opacity";

const reveal = (): void => {
    if (!prefersReducedMotion.current) { for (const id of feed.incoming) revealed.add(id); }

    feed.showIncoming();
};

$effect(() => {
    if (feed.incoming.length > 0 && straightIn) reveal();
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

const showIncoming = async (): Promise<void> => {
    reveal();
    window.scrollTo({ top: 0, behavior: prefersReducedMotion.current ? "auto" : "smooth" });

    // The pill is gone by then, so focus would fall to the page.
    await tick();
    list?.focus({ preventScroll: true });
};
</script>

<svelte:window bind:scrollY />

<div class="timeline" aria-busy={feed.loading}>
    <div class="timeline__incoming" aria-live="polite">
        {#if feed.incoming.length > 0 && !straightIn}
            <button
                type="button"
                class="timeline__pill"
                out:fade={{ duration: motionMs(EXIT) }}
                onclick={() => void showIncoming()}
            >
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
            {#each statuses as status, i (status.id)}
                <!-- Dropping the class once grown frees the post from the clip. -->
                <li
                    class="timeline__item"
                    class:timeline__item--new={revealed.has(status.id)}
                    class:timeline__item--joined={joins[i]}
                    ontransitionend={(event) => {
                        if (event.target === event.currentTarget && event.propertyName === grown) {
                            revealed.delete(status.id);
                        }
                    }}
                >
                    <ThreadStatus
                        {status}
                        {store}
                        {lookup}
                        joinAbove={joins[i]}
                        joinBelow={joins[i + 1] ?? false}
                        {domain}
                        {instanceIcon}
                        {now}
                        {viewerId}
                        {actions}
                        {onreply}
                        {toast}
                    />
                </li>
            {/each}
        </ol>
    {/if}

    {#if feed.error !== undefined}
        <div class="timeline__notice" role="alert">
            <p class="timeline__message">Couldn't load posts.</p>
            <Button variant="soft" onclick={retry}>Retry</Button>
        </div>
    {:else if !empty}
        {#if feed.done}
            <p class="timeline__end">You're all caught up.</p>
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
        --timeline-bleed: calc(-1 * var(--sheet-inset, var(--space-5)));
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

    .timeline__list {
        margin: 0 var(--timeline-bleed);
        padding: 0;
        list-style: none;
        transition: opacity var(--duration-base) var(--ease-out);

        @starting-style {
            opacity: 0;
        }
    }

    .timeline__item {
        border-top: 1px solid var(--border);

        /* The line between the two avatars takes the place of the divider. */
        &.timeline__item--joined {
            border-top: 0;
        }

        &.timeline__item--new {
            interpolate-size: allow-keywords;
            overflow: clip;
            overflow-clip-margin: var(--space-2);
            transition:
                height var(--duration-spring) var(--ease-out),
                opacity var(--duration-base) var(--ease-out);

            @starting-style {
                height: 0;
                opacity: 0;
            }
        }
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

    @media (width < 43.75em) {
        .timeline {
            --timeline-top: calc(var(--size-top-bar) + var(--space-2));
        }
    }
}
</style>
