<script lang="ts">
import { untrack } from "svelte";
import { useApp } from "../../ui/app-context.ts";
import EmptyState from "../../ui/empty-state.svelte";
import FeedList, { type FeedListText } from "../../ui/feed-list.svelte";
import FeedRow from "../../ui/feed-row.svelte";
import { grow } from "../../ui/motion.ts";
import { collapseAnswered, focusAfterAnswer } from "./answered.svelte.ts";
import { EMPTY_ALL, EMPTY_MENTIONS } from "./empty.ts";
import NotificationGroup from "./notification-group.svelte";
import NotificationHeading from "./notification-heading.svelte";
import type { NotificationsState } from "./notifications.svelte.ts";
import NotificationsSkeleton from "./notifications-skeleton.svelte";
import { laterMarker, newCount, newestShownId, newNotificationsLabel, rowKind } from "./row.ts";

type Props = {
    /** Where the feeds, follow requests and read marker are read from. */
    notifications: NotificationsState;
    /** Which feed to show. Only `"all"` marks what the viewer sees as read. */
    feed: "all" | "mentions";
    /** Shows a post as a row with its words, as in the side panel, not in full. */
    compact?: boolean;
    /** Shows only the first `limit` notifications, with no way to load older ones. */
    limit?: number;
    /** The element that scrolls the list, when it isn't the page. */
    scroller?: HTMLElement;
};

const TEXT: FeedListText = {
    stale: "These notifications are out of date.",
    what: "notifications",
    more: "Load older notifications",
    incoming: newNotificationsLabel,
};

// The headings' entries among the keys of the groups, which are never these words.
const NEW = "New";
const EARLIER = "Earlier";

let { notifications, feed, compact = false, limit, scroller }: Props = $props();

const app = useApp();

let list = $state<HTMLElement>();
let emptyText = $state<HTMLElement>();
let atTop = $state(false);
let visible = $state(document.visibilityState === "visible");
let focused = $state(document.hasFocus());
// What was read when the list was first shown or the viewer last came back, so what is unread
// stays highlighted while they look.
let shownMarker = $state.raw<{ id: string | undefined }>();
// The groups a live update brought whose rows haven't grown in yet.
const arriving = new Set<string>();
let shownKeys: readonly string[] = [];

const feedState = $derived(feed === "all" ? notifications.all : notifications.mentions);
const emptyState = $derived(feed === "all" ? EMPTY_ALL : EMPTY_MENTIONS);
// A group the store doesn't have yet, which is live and being fetched, has no row.
const keys = $derived(
    feedState.ids.filter((key) => app.store?.group(key) !== undefined).slice(0, limit),
);
const newest = $derived(newestShownId(keys, (key) => app.store?.group(key)));
const isEmpty = $derived(feedState.ids.length === 0);
// What the dots and headings take as read: the later of the snapshot and what was cleared since.
const readUpTo = $derived(laterMarker(shownMarker, notifications.cleared));
const fresh = $derived(newCount(keys, (key) => app.store?.group(key), readUpTo));
const entries = $derived.by(() => {
    if (fresh === 0) return keys;

    const earlier = keys.slice(fresh);

    return [NEW, ...keys.slice(0, fresh), ...(earlier.length > 0 ? [EARLIER, ...earlier] : [])];
});

$effect(() => {
    if (notifications.unread.loaded && shownMarker === undefined) {
        shownMarker = { id: notifications.unread.marker };
    }
});

// A dot clears when the viewer returns, before the mark that the return allows has moved the marker.
const snapshotMarker = (): void => {
    if (shownMarker !== undefined && shownMarker.id !== notifications.unread.marker) {
        shownMarker = { id: notifications.unread.marker };
    }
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
    const rows = [
        ...list.querySelectorAll<HTMLElement>(":scope > .notification-list__item:not([inert])"),
    ];

    for (const [index, key] of keys.entries()) {
        if (!arriving.delete(key)) continue;

        // A row that stayed or was only pushed down doesn't arrive.
        const before = shownKeys.indexOf(key);
        if (before !== -1 && before <= index) continue;

        if (rows[index]) grow(rows[index]);
    }

    shownKeys = keys;
});

// Reads are marked from the top of "all" only, and only while the viewer can see it.
// A mark before the marker loads would be overwritten by it.
$effect(() => {
    // A mark that failed is sent again when the connection changes.
    void app.live?.state;
    if (feed !== "all" || !notifications.unread.loaded) return;
    if (!atTop || !visible || !focused || newest === undefined) return;

    const id = newest;
    untrack(() => void notifications.unread.markRead(id));
});

// Whether the row of the group `key` is a whole post, which has lines around it.
const wholePost = (key: string): boolean => {
    const type = app.store?.group(key)?.type;

    return !compact && type !== undefined && rowKind(type) === "status";
};

// Whether the follow request of the group `key` is answered, or undefined for any other group.
const answered = (key: string): boolean | undefined => {
    const group = app.store?.group(key);
    if (group?.type !== "follow_request") return undefined;

    return notifications.requests.outcome(group.sample_account_ids[0]) !== undefined;
};
const leave = collapseAnswered({
    ids: () => feedState.ids,
    answered: (key) => answered(key) === true,
    focus: () => (isEmpty ? emptyText : list),
});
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
    feed={feedState}
    text={TEXT}
    {scroller}
    paged={limit === undefined}
    onreveal={reveal}
    bind:list
    bind:emptyElement={emptyText}
    bind:atTop
>
    {#snippet skeleton()}
        <NotificationsSkeleton {feed} {compact} />
    {/snippet}

    {#snippet empty()}
        <EmptyState {...emptyState} />
    {/snippet}

    {#each entries as key (key)}
        {#if key === NEW || key === EARLIER}
            <NotificationHeading level={compact ? 3 : 2}>{key}</NotificationHeading>
        {:else}
            <li
                class="notification-list__item"
                class:notification-list__item--post={wholePost(key)}
                data-id={key}
                data-feed-keep={answered(key) === false ? "" : undefined}
                out:leave|global={key}
            >
                <FeedRow id={key}>
                    <NotificationGroup
                        groupKey={key}
                        marker={readUpTo}
                        {compact}
                        requests={notifications.requests}
                        peopleOf={(group) => notifications.peopleOf(group)}
                        onanswered={() => void focusAfterAnswer(list, key)}
                    />
                </FeedRow>
            </li>
        {/if}
    {/each}
</FeedList>

<style>
@layer components {
    /* A whole post brings its own room. */
    :global(.feed-list__list:has(> .notification-list__item:first-child:not(.notification-list__item--post))),
    :global(.feed-list__list:has(> .notification-heading:first-child)) {
        padding-block-start: var(--space-2);
    }

    :global(.feed-list__list:has(> .notification-list__item:last-child:not(.notification-list__item--post))) {
        padding-block-end: var(--space-2);
    }

    /* A post's line stands apart from the heading, which would else close the rows above it. */
    :global(.notification-heading:has(+ .notification-list__item--post) > .notification-heading__text) {
        padding-block-end: var(--space-3);
    }

    /* Only a whole post has lines, one above and one below. */
    .notification-list__item {
        interpolate-size: allow-keywords;
        border-top-width: 0;

        &.notification-list__item--post {
            border-top-width: var(--line);
            border-bottom: var(--line) solid var(--border);
        }

        /* The post above has the line between them, also past a collapsing row. The list's ends
           have their own. */
        &.notification-list__item--post:first-child,
        :global(.notification-list__item--post) + &.notification-list__item--post,
        :global(.notification-list__item--post + [inert]) + &.notification-list__item--post {
            border-top-width: 0;
        }

        &.notification-list__item--post:last-child {
            border-bottom-width: 0;
        }
    }
}
</style>
