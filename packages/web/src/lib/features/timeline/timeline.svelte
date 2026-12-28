<script lang="ts">
import type { ComponentProps, Snippet } from "svelte";
import { SvelteSet } from "svelte/reactivity";
import { prefersReducedMotion } from "svelte/motion";
import type { OutboxPost } from "../../app/outbox.svelte.ts";
import type { FeedState } from "../../store/state.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import EmptyState from "../../ui/empty-state.svelte";
import ErrorState from "../../ui/error-state.svelte";
import FeedList, { type FeedListText } from "../../ui/feed-list.svelte";
import FeedRow from "../../ui/feed-row.svelte";
import { keepFocus } from "../../ui/keep-focus.ts";
import ListOriginal from "../../ui/list-original.svelte";
import { newPostsLabel } from "../../ui/status/labels.ts";
import { joinsAbove } from "../../ui/status/thread.ts";
import ThreadStatus from "../status/thread-status.svelte";
import TimelineSkeleton from "./timeline-skeleton.svelte";

type Props = {
    feed: FeedState;
    /** What an empty feed says. */
    empty: ComponentProps<typeof EmptyState>;
    /** Statuses shown first, each with a pinned line, and left out of `feed`. Not loaded here. */
    pinned?: FeedState;
    /** The original page of the account whose posts these are, when it is on another server. */
    original?: string;
    /** Whether an error is one row even without posts, as other things show beside the feed. */
    line?: boolean;
    /** Unsent posts, shown above the feed's. */
    pending?: readonly OutboxPost[];
    /** What ends the feed, in place of "You're all caught up.", when `original` doesn't. */
    end?: string | Snippet;
};

const TEXT: FeedListText = {
    stale: "This timeline is out of date.",
    what: "posts",
    more: "Load older posts",
    incoming: newPostsLabel,
};

let {
    feed,
    empty: emptyState,
    pinned,
    original,
    line = false,
    pending = [],
    end,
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

// Keeps the error up while a retry runs, as a load clears it.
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
    <ErrorState
    class="timeline__pinned-error"
    line
    message="Couldn't load pinned posts."
    onretry={retryPinned}
    busy={retrying}
    {@attach keepFocus(() => list)}
/>
{/if}

<FeedList
    {feed}
    bind:list
    waiting={!pinnedSettled}
    extraRows={pending.length > 0}
    {line}
    text={TEXT}
    onreveal={reveal}
    end={original === undefined ? end : originalEnd}
>
    {#snippet skeleton()}
        <TimelineSkeleton />
    {/snippet}

    {#snippet empty()}
        <EmptyState {...emptyState} />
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
    /* Its line stays when no posts follow. The first post's own top line lies on it. */
    :global(.timeline__pinned-error) {
        margin-block-end: calc(-1 * var(--line));
        border-block-end: var(--line) solid var(--border);
    }

    .timeline__item {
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
}
</style>
