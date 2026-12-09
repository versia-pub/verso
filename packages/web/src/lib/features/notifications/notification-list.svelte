<script lang="ts">
import { tick, untrack } from "svelte";
import { fade } from "svelte/transition";
import { prefersReducedMotion } from "svelte/motion";
import type { Status as ApiStatus } from "../../api/mod.ts";
import type { StatusActions } from "../../store/actions.ts";
import type { StatusLookup } from "../../store/lookup.ts";
import type { FeedState, StoreState } from "../../store/state.svelte.ts";
import Button from "../../ui/button.svelte";
import EmptyState from "../../ui/empty-state.svelte";
import { EXIT, motionMs } from "../../ui/motion.ts";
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
    /** Shows a post as a line, the start of its text and Reply and Favourite, not in full. */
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
    /** The id of the newest notification read, as it is now. The list keeps the first one loaded. */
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
let top = $state<HTMLElement>();
let atTop = $state(false);
let visible = $state(document.visibilityState === "visible");
let focused = $state(document.hasFocus());
let now = $state(new Date());
let scrollY = $state(0);
let scrollTop = $state(0);
// What was read when the list was first shown, so what is new stays highlighted while it is open.
let shownMarker = $state.raw<{ id: string | undefined }>();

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

$effect(() => {
    if (feed.incoming.length > 0 && straightIn) feed.showIncoming();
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

const showIncoming = async (): Promise<void> => {
    feed.showIncoming();
    const behavior = prefersReducedMotion.current ? "auto" : "smooth";
    (scroller ?? window).scrollTo({ top: 0, behavior });

    // The pill is gone by then, so focus would fall to the page.
    await tick();
    list?.focus({ preventScroll: true });
};
</script>

<svelte:window
    bind:scrollY
    onfocus={() => (focused = true)}
    onblur={() => (focused = false)}
/>
<svelte:document onvisibilitychange={() => (visible = document.visibilityState === "visible")} />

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
        <EmptyState {...emptyState} />
    {:else if !empty}
        <ol class="notification-list__list" tabindex="-1" bind:this={list}>
            {#each keys as key (key)}
                <li class="notification-list__item">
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
    }

    .notification-list__top {
        height: 0;
    }

    .notification-list__list {
        margin: 0 var(--notification-list-bleed);
        padding: 0;
        list-style: none;
    }

    /* Stronger than `--border`, which is close to the unread tint in dark mode. */
    .notification-list__item {
        border-top: 1px solid var(--notification-list-divider);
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
