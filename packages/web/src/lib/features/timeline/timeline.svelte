<script lang="ts">
import { SvelteSet } from "svelte/reactivity";
import { prefersReducedMotion } from "svelte/motion";
import type { OutboxPost } from "../../app/outbox.svelte.ts";
import type { FeedState } from "../../store/state.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import FeedList, { type FeedListText } from "../../ui/feed-list.svelte";
import FeedRow from "../../ui/feed-row.svelte";
import { keepFocus, keepRowFocus } from "../../ui/keep-focus.ts";
import ListNotice from "../../ui/list-notice.svelte";
import ListOriginal from "../../ui/list-original.svelte";
import { newPostsLabel } from "../../ui/status/labels.ts";
import { joinsAbove } from "../../ui/status/thread.ts";
import ThreadStatus from "../status/thread-status.svelte";
import TimelineSkeleton from "./timeline-skeleton.svelte";

type Props = {
    feed: FeedState;
    /** What an empty feed says. */
    emptyText?: string;
    /** Statuses shown first, each with a pinned line, and left out of `feed`. Not loaded here. */
    pinned?: FeedState;
    /** The original page of the account whose posts these are, when it is on another server. */
    original?: string;
    /** Unsent posts, shown above the feed's. */
    pending?: readonly OutboxPost[];
};

const TEXT: FeedListText = {
    stale: "This timeline is out of date.",
    error: "Couldn't load posts.",
    more: "Load older posts",
    incoming: newPostsLabel,
};

let {
    feed,
    emptyText = "Nothing here yet. Posts from people you follow will show up.",
    pinned,
    original,
    pending = [],
}: Props = $props();

const app = useApp();

// The posts a live update revealed, which are the only ones that grow in.
const revealed = new SvelteSet<string>();

const statusesOf = (ids: readonly string[]) => ids.flatMap((id) => app.store?.status(id) ?? []);

const pinnedStatuses = $derived(pinned === undefined ? [] : statusesOf(pinned.ids));
const pendingById = $derived(new Map(pending.map((post) => [post.status.id, post])));
const statuses = $derived.by(() => {
    const pins = new Set(pinnedStatuses.map(({ id }) => id));
    const loaded = statusesOf(feed.ids).filter(({ id }) => !pins.has(id));

    return [...pending.map((post) => post.status), ...loaded];
});
// Pins that load late would push the posts down, so nothing shows until they settle.
const pinnedSettled = $derived(pinned === undefined || pinned.settled);
const joins = $derived(joinsAbove(statuses));

// The transition that ends a grow-in. Without `interpolate-size`, height doesn't transition.
const grown = CSS.supports("interpolate-size", "allow-keywords") ? "height" : "opacity";

const reveal = (ids: readonly string[]): void => {
    if (prefersReducedMotion.current) return;

    for (const id of ids) revealed.add(id);
};

// Keeps the notice up while a retry runs, as a load clears the error it shows.
let retrying = $state(false);
let list: HTMLElement | undefined = $state();

const retryPinned = async (): Promise<void> => {
    if (pinned === undefined) return;

    retrying = true;
    await pinned.loadNewest();
    retrying = false;
};
</script>

{#snippet originalEnd()}
    {#if original !== undefined}
        <ListOriginal text="Older posts may be missing." href={original} />
    {/if}
{/snippet}

{#if pinned !== undefined && (pinned.error !== undefined || retrying)}
    <div class="timeline__notice" {@attach keepFocus(() => list)}>
    <ListNotice
        message="Couldn't load pinned posts."
        action="Retry"
        onaction={retryPinned}
        alert
    />
</div>
{/if}

<FeedList
    {feed}
    bind:list
    waiting={!pinnedSettled}
    extraRows={pending.length > 0}
    text={TEXT}
    onreveal={reveal}
    end={original === undefined ? undefined : originalEnd}
>
    {#snippet skeleton()}
        <TimelineSkeleton />
    {/snippet}

    {#snippet empty()}
        <p class="timeline__message">{emptyText}</p>
    {/snippet}

    {#each pinnedStatuses as status (status.id)}
        <li class="timeline__item">
            <FeedRow id={status.id}>
                <ThreadStatus {status} showParent={false} pinned />
            </FeedRow>
        </li>
    {/each}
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
            {@attach pendingById.has(status.id) && keepRowFocus}
        >
            <FeedRow id={status.id}>
                <ThreadStatus
                    {status}
                    joinAbove={joins[i]}
                    joinBelow={joins[i + 1] ?? false}
                    pending={pendingById.get(status.id)}
                />
            </FeedRow>
        </li>
    {/each}
</FeedList>

<style>
@layer components {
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
        padding-inline: var(--post-inset);
    }

    .timeline__message {
        margin: 0;
        padding: var(--space-4) var(--post-inset);
        color: var(--muted);
    }
}
</style>
