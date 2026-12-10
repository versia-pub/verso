<script lang="ts">
import { tick, untrack } from "svelte";
import { fade, type TransitionConfig } from "svelte/transition";
import { prefersReducedMotion } from "svelte/motion";
import type { Status as ApiStatus } from "../../api/mod.ts";
import type { StatusActions } from "../../store/actions.ts";
import type { StatusLookup } from "../../store/lookup.ts";
import type { FeedState, StoreState } from "../../store/state.svelte.ts";
import Button from "../../ui/button.svelte";
import EmptyState from "../../ui/empty-state.svelte";
import { collapse, EXIT, grow, motionMs } from "../../ui/motion.ts";
import { focusAfterAnswer } from "./answered.ts";
import { type Empty, EMPTY_ALL } from "./empty.ts";
import NotificationGroup from "./notification-group.svelte";
import type { FollowRequestPage, FollowRequests } from "./requests.ts";
import { newestShownId, newNotificationsLabel } from "./row.ts";

type Props = {
    feed: FeedState;
    /** What an empty list says. */
    empty?: Empty;
    /** Where the feed's keys are looked up. */
    store: StoreState;
    /** The instance's domain, for the handle of a local account. */
    domain: string;
    /** The instance's icon, shown beside the domain of a local account. */
    instanceIcon?: string;
    /** Makes the favourite, boost and bookmark buttons work. They are off without it. */
    actions?: StatusActions;
    /** Fetches the parents of replies. They aren't shown without it. */
    lookup?: StatusLookup;
    /** Shows a post as a line, the start of its text and its actions, not in full. */
    compact?: boolean;
    /** Called with the status a reply answers. The reply buttons are off without it. */
    onreply?: (status: ApiStatus) => void;
    /** Shows a message when something fails. */
    toast: (message: string) => void;
    /** The signed-in account's id. */
    viewerId?: string;
    /** Answers the follow requests. */
    requests: FollowRequests;
    /** Gets the first page of the accounts of a group. */
    loadAccounts: (groupKey: string) => Promise<FollowRequestPage>;
    /** Whether `marker` has been loaded. */
    markerLoaded: boolean;
    /**
     * The id of the newest notification read, as it is now. The list measures what is unread by a
     * snapshot of it, taken when it is first loaded and when the viewer returns.
     */
    marker: string | undefined;
    /** Called with the newest notification shown while the top of the list is seen. */
    onseen?: (newestId: string) => void;
    /** Shows only the first `limit` notifications, with no way to load older ones. */
    limit?: number;
    /** The element that scrolls the list, when it isn't the page. */
    scroller?: HTMLElement;
};

/** How far before the end of the list the next page starts to load, in pixels. */
const PRELOAD = 600;
/** How often the ages are updated. */
const TICK = 60_000;
/** How near the top of the page counts as at the top, in pixels. */
const TOP = 8;

let {
    feed,
    empty: emptyState = EMPTY_ALL,
    store,
    domain,
    instanceIcon,
    actions,
    lookup,
    compact = false,
    onreply,
    toast,
    viewerId,
    requests,
    loadAccounts,
    markerLoaded,
    marker,
    onseen,
    limit,
    scroller,
}: Props = $props();

let asked = $state(false);
let sentinel = $state<HTMLElement>();
let list = $state<HTMLElement>();
let emptyText = $state<HTMLElement>();
let top = $state<HTMLElement>();
let atTop = $state(false);
let visible = $state(document.visibilityState === "visible");
let focused = $state(document.hasFocus());
let now = $state(new Date());
let scrollY = $state(0);
let scrollTop = $state(0);
// What was read when the list was first shown or the viewer last came back, so what is unread
// stays highlighted while they look.
let shownMarker = $state.raw<{ id: string | undefined }>();
// The groups a live update brought whose rows haven't grown in yet.
const arriving = new Set<string>();
let shownKeys: readonly string[] = [];

// A group the store doesn't have yet, which is live and being fetched, has no row.
const keys = $derived(
    feed.ids.filter((key) => store.group(key) !== undefined).slice(0, limit),
);
const newest = $derived(newestShownId(keys, (key) => store.group(key)));
const empty = $derived(feed.ids.length === 0);
const firstLoad = $derived(empty && (feed.loading || !asked));
const retry = $derived(empty || feed.stale ? () => feed.loadNewest() : () => feed.loadOlder());
const more = $derived(!feed.done && !feed.loading && !feed.stale && feed.error === undefined);
// Nothing moves under the viewer when the list is empty or they're at the top, so they go straight in.
const straightIn = $derived(empty || (scroller ? scrollTop : scrollY) <= TOP);

$effect(() => {
    if (markerLoaded && shownMarker === undefined) shownMarker = { id: marker };
});

// A bar clears when the viewer returns, before the mark that the return allows has moved the marker.
const snapshotMarker = (): void => {
    if (shownMarker !== undefined && shownMarker.id !== marker) shownMarker = { id: marker };
};

// Loads the newest page once, if nothing has been loaded yet.
$effect(() => {
    untrack(() => {
        if (feed.ids.length === 0 && !feed.loading) void feed.loadNewest();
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

const reveal = (): void => {
    for (const key of feed.incoming) arriving.add(key);
    feed.showIncoming();
};

$effect(() => {
    if (feed.incoming.length > 0 && straightIn) reveal();
});

// Runs once the rows are in their new order, before they are painted.
$effect(() => {
    if (!list) {
        shownKeys = [];
        return;
    }

    // A row that is collapsing is inert, and still in the list.
    const rows = [...list.querySelectorAll<HTMLElement>(":scope > li:not([inert])")];

    for (const [index, key] of keys.entries()) {
        if (!arriving.delete(key)) continue;

        // A row that stayed or was only pushed down doesn't arrive.
        const before = shownKeys.indexOf(key);
        if (before !== -1 && before <= index) continue;

        if (rows[index]) grow(rows[index]);
    }

    shownKeys = keys;
});

// Reads are marked from the top of the list only, and only while the viewer can see it.
$effect(() => {
    if (top === undefined) return;

    const observer = new IntersectionObserver((entries) => {
        atTop = entries[entries.length - 1].isIntersecting;
    });
    observer.observe(top);

    return () => observer.disconnect();
});

// A mark before the marker loads would be overwritten by it.
$effect(() => {
    if (!markerLoaded || !atTop || !visible || !focused || newest === undefined) return;

    const id = newest;
    untrack(() => onseen?.(id));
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

// The groups of answered requests that left the list, which collapse as they go.
const collapsing = new Set<string>();

// Runs before the rows are removed. A transition can't read this safely, since its component may be going.
$effect.pre(() => {
    const ids = new Set(feed.ids);
    for (const key of shownKeys) {
        const group = ids.has(key) ? undefined : store.group(key);
        if (group?.type === "follow_request" && requests.outcome(group.sample_account_ids[0])) {
            collapsing.add(key);
        }
    }
});

// Focus in a collapsing row goes to the list, or to the empty text.
const leave = (node: HTMLElement, key: string): TransitionConfig => {
    if (!collapsing.delete(key)) return { duration: 0 };

    if (node.contains(document.activeElement)) {
        void tick().then(() => (empty ? emptyText : list)?.focus({ preventScroll: true }));
    }

    return collapse(node);
};

const showIncoming = async (): Promise<void> => {
    reveal();
    const behavior = prefersReducedMotion.current ? "auto" : "smooth";
    (scroller ?? window).scrollTo({ top: 0, behavior });

    // The pill is gone by then, so focus would fall to the page.
    await tick();
    list?.focus({ preventScroll: true });
};
</script>

<svelte:window
    bind:scrollY
    onfocus={() => {
        if (!focused) snapshotMarker();
        focused = true;
    }}
    onblur={() => (focused = false)}
/>
<svelte:document
    onvisibilitychange={() => {
        const shown = document.visibilityState === "visible";
        if (shown && !visible) snapshotMarker();
        visible = shown;
    }}
/>

<div class="notification-list" aria-busy={feed.loading}>
    <div class="notification-list__incoming" aria-live="polite">
        {#if feed.incoming.length > 0 && !straightIn}
            <button
                type="button"
                class="notification-list__pill"
                out:fade={{ duration: motionMs(EXIT) }}
                onclick={() => void showIncoming()}
            >
                {newNotificationsLabel(feed.incoming.length)}
            </button>
        {/if}
    </div>

    {#if feed.stale}
        <div class="notification-list__notice">
            <p class="notification-list__message">These notifications are out of date.</p>
            <Button variant="soft" onclick={() => feed.loadNewest()}>Reload</Button>
        </div>
    {/if}

    <div class="notification-list__top" bind:this={top}></div>

    {#if firstLoad}
        <p class="notification-list__message">Loading notifications…</p>
    {:else if empty && feed.error === undefined}
        <div class="notification-list__empty" tabindex="-1" bind:this={emptyText}>
            <EmptyState {...emptyState} />
        </div>
    {:else if !empty}
        <ol class="notification-list__list" tabindex="-1" bind:this={list}>
            {#each keys as key (key)}
                <li class="notification-list__item" data-id={key} out:leave|global={key}>
                    <NotificationGroup
                        groupKey={key}
                        {store}
                        {domain}
                        {instanceIcon}
                        {now}
                        {viewerId}
                        marker={shownMarker}
                        {actions}
                        {lookup}
                        {compact}
                        {onreply}
                        {toast}
                        {requests}
                        {loadAccounts}
                        onanswered={() => void focusAfterAnswer(list, key)}
                    />
                </li>
            {/each}
        </ol>
    {/if}

    {#if feed.error !== undefined}
        <div class="notification-list__notice" role="alert">
            <p class="notification-list__message">Couldn't load notifications.</p>
            <Button variant="soft" onclick={retry}>Retry</Button>
        </div>
    {:else if !empty && limit === undefined}
        {#if feed.done}
            <p class="notification-list__end">You're all caught up.</p>
        {:else}
            <div class="notification-list__more">
                <div class="notification-list__sentinel" bind:this={sentinel}></div>
                <Button variant="soft" onclick={() => feed.loadOlder()}>
                    {feed.loading ? "Loading…" : "Load older notifications"}
                </Button>
            </div>
        {/if}
    {/if}
</div>

<style>
@layer components {
    .notification-list {
        --notification-list-top: var(--space-4);
        /* Lets the dividers run to the edges of the sheet, past its padding. */
        --notification-list-bleed: calc(-1 * var(--sheet-inset, var(--space-5)));
        --notification-list-divider: color-mix(in srgb, var(--text) 14%, transparent);
    }

    .notification-list__incoming {
        position: sticky;
        top: var(--notification-list-top);
        z-index: 2;
        display: flex;
        justify-content: center;
        height: 0;
    }

    .notification-list__pill {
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

    /* Inset, so the panel's scroll box doesn't clip the ring after focus lands here. */
    .notification-list__empty:focus-visible {
        outline-offset: -3px;
    }

    .notification-list__top {
        height: 0;
    }

    .notification-list__list {
        margin: 0 var(--notification-list-bleed);
        padding: 0;
        list-style: none;
        transition: opacity var(--duration-base) var(--ease-out);

        @starting-style {
            opacity: 0;
        }
    }

    /* Stronger than `--border`, which is close to the unread tint in dark mode. */
    .notification-list__item {
        border-top: 1px solid var(--notification-list-divider);
        interpolate-size: allow-keywords;
    }

    .notification-list__notice {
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

    /* Reads as a button on the box, and still shows its hover. */
    .notification-list__notice :global(.button.button--soft) {
        background: var(--surface);

        &:hover {
            border-color: var(--muted);
            background: color-mix(in srgb, var(--text) 6%, var(--surface));
            filter: none;
        }
    }

    .notification-list__message {
        margin: 0;
        color: var(--muted);
    }

    .notification-list__notice .notification-list__message {
        color: var(--text);
    }

    .notification-list__more {
        display: flex;
        margin-inline: var(--notification-list-bleed);
        justify-content: center;
        padding-block: var(--space-4);
        border-top: 1px solid var(--border);
    }

    .notification-list__end {
        margin: 0 var(--notification-list-bleed);
        padding-block: var(--space-5) var(--space-2);
        border-top: 1px solid var(--border);
        color: var(--muted);
        text-align: center;
    }

    @media (width < 43.75em) {
        .notification-list {
            --notification-list-top: calc(var(--size-top-bar) + var(--space-2));
        }
    }
}
</style>
