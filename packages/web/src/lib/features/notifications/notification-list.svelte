<script lang="ts">
import { tick, untrack } from "svelte";
import type { TransitionConfig } from "svelte/transition";
import type { Account } from "../../api/mod.ts";
import type { Page } from "../../load/paged-list.svelte.ts";
import type { FeedState } from "../../store/state.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import EmptyState from "../../ui/empty-state.svelte";
import { everyMinute } from "../../ui/every-minute.ts";
import FeedList, { type FeedListText } from "../../ui/feed-list.svelte";
import { collapse, grow } from "../../ui/motion.ts";
import { focusAfterAnswer } from "./answered.ts";
import { type Empty, EMPTY_ALL } from "./empty.ts";
import NotificationGroup from "./notification-group.svelte";
import type { FollowRequests } from "./requests.ts";
import { newestShownId, newNotificationsLabel } from "./row.ts";

type Props = {
    feed: FeedState;
    /** What an empty list says. */
    empty?: Empty;
    /** Shows a post as a line, the start of its text and its actions, not in full. */
    compact?: boolean;
    /** Answers the follow requests. */
    requests: FollowRequests;
    /** Gets the first page of the accounts of a group. */
    loadAccounts: (groupKey: string) => Promise<Page<Account>>;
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

const TEXT: FeedListText = {
    stale: "These notifications are out of date.",
    loading: "Loading notifications…",
    error: "Couldn't load notifications.",
    more: "Load older notifications",
    incoming: newNotificationsLabel,
};

let {
    feed,
    empty: emptyState = EMPTY_ALL,
    compact = false,
    requests,
    loadAccounts,
    markerLoaded,
    marker,
    onseen,
    limit,
    scroller,
}: Props = $props();

const app = useApp();

let list = $state<HTMLElement>();
let emptyText = $state<HTMLElement>();
let atTop = $state(false);
let visible = $state(document.visibilityState === "visible");
let focused = $state(document.hasFocus());
let now = $state(new Date());
// What was read when the list was first shown or the viewer last came back, so what is unread
// stays highlighted while they look.
let shownMarker = $state.raw<{ id: string | undefined }>();
// The groups a live update brought whose rows haven't grown in yet.
const arriving = new Set<string>();
let shownKeys: readonly string[] = [];

// A group the store doesn't have yet, which is live and being fetched, has no row.
const keys = $derived(
    feed.ids.filter((key) => app.store?.group(key) !== undefined).slice(0, limit),
);
const newest = $derived(newestShownId(keys, (key) => app.store?.group(key)));
const isEmpty = $derived(feed.ids.length === 0);

$effect(() => {
    if (markerLoaded && shownMarker === undefined) shownMarker = { id: marker };
});

// A bar clears when the viewer returns, before the mark that the return allows has moved the marker.
const snapshotMarker = (): void => {
    if (shownMarker !== undefined && shownMarker.id !== marker) shownMarker = { id: marker };
};

const reveal = (ids: readonly string[]): void => {
    for (const key of ids) arriving.add(key);
};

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
// A mark before the marker loads would be overwritten by it.
$effect(() => {
    if (!markerLoaded || !atTop || !visible || !focused || newest === undefined) return;

    const id = newest;
    untrack(() => onseen?.(id));
});

$effect(() => everyMinute((time) => (now = time)));

// The groups of answered requests that left the list, which collapse as they go.
const collapsing = new Set<string>();

// Runs before the rows are removed. A transition can't read this safely, since its component may be going.
$effect.pre(() => {
    const ids = new Set(feed.ids);
    for (const key of shownKeys) {
        const group = ids.has(key) ? undefined : app.store?.group(key);
        if (group?.type === "follow_request" && requests.outcome(group.sample_account_ids[0])) {
            collapsing.add(key);
        }
    }
});

// Focus in a collapsing row goes to the list, or to the empty text.
const leave = (node: HTMLElement, key: string): TransitionConfig => {
    if (!collapsing.delete(key)) return { duration: 0 };

    if (node.contains(document.activeElement)) {
        void tick().then(() => (isEmpty ? emptyText : list)?.focus({ preventScroll: true }));
    }

    return collapse(node);
};
</script>

<svelte:window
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

<FeedList
    {feed}
    text={TEXT}
    {scroller}
    paged={limit === undefined}
    onreveal={reveal}
    bind:list
    bind:emptyElement={emptyText}
    bind:atTop
>
    {#snippet empty()}
        <EmptyState {...emptyState} />
    {/snippet}

    {#each keys as key (key)}
        <li class="notification-list__item" data-id={key} out:leave|global={key}>
            <NotificationGroup
                groupKey={key}
                {now}
                marker={shownMarker}
                {compact}
                {requests}
                {loadAccounts}
                onanswered={() => void focusAfterAnswer(list, key)}
            />
        </li>
    {/each}
</FeedList>

<style>
@layer components {
    /* Stronger than `--border`, which is close to the unread tint in dark mode. */
    .notification-list__item {
        border-top: 1px solid color-mix(in srgb, var(--text) 14%, transparent);
        interpolate-size: allow-keywords;
    }
}
</style>
