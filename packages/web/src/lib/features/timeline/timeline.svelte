<script lang="ts">
import { tick } from "svelte";
import { SvelteSet } from "svelte/reactivity";
import { prefersReducedMotion } from "svelte/motion";
import type { FeedState } from "../../store/state.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import { everyMinute } from "../../ui/every-minute.ts";
import FeedList, { type FeedListText } from "../../ui/feed-list.svelte";
import ListNotice from "../../ui/list-notice.svelte";
import ListOriginal from "../../ui/list-original.svelte";
import { newPostsLabel } from "../../ui/status/labels.ts";
import { joinsAbove } from "../../ui/status/thread.ts";
import ThreadStatus from "../status/thread-status.svelte";

type Props = {
    feed: FeedState;
    /** What an empty feed says. */
    emptyText?: string;
    /** Statuses shown first, each with a pinned line, and left out of `feed`. Not loaded here. */
    pinned?: FeedState;
    /** The original page of the account whose posts these are, when it is on another server. */
    original?: string;
};

const TEXT: FeedListText = {
    stale: "This timeline is out of date.",
    loading: "Loading posts…",
    error: "Couldn't load posts.",
    more: "Load older posts",
    incoming: newPostsLabel,
};

let {
    feed,
    emptyText = "Nothing here yet. Posts from people you follow will show up.",
    pinned,
    original,
}: Props = $props();

const app = useApp();

let now = $state(new Date());
// The posts a live update revealed, which are the only ones that grow in.
const revealed = new SvelteSet<string>();

const statusesOf = (ids: readonly string[]) => ids.flatMap((id) => app.store?.status(id) ?? []);

const pinnedStatuses = $derived(pinned === undefined ? [] : statusesOf(pinned.ids));
const statuses = $derived.by(() => {
    const pins = new Set(pinnedStatuses.map(({ id }) => id));

    return statusesOf(feed.ids).filter(({ id }) => !pins.has(id));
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
let notice: HTMLElement | undefined = $state();
let list: HTMLElement | undefined = $state();

const retryPinned = async (): Promise<void> => {
    if (pinned === undefined) return;

    retrying = true;
    await pinned.loadNewest();

    const hadFocus = notice?.contains(document.activeElement) ?? false;
    retrying = false;
    if (!hadFocus || pinned.error !== undefined) return;

    await tick();
    list?.focus({ preventScroll: true });
};

$effect(() => everyMinute((time) => (now = time)));
</script>

{#snippet originalEnd()}
    {#if original !== undefined}
        <ListOriginal text="Older posts may be missing." href={original} />
    {/if}
{/snippet}

{#if pinned !== undefined && (pinned.error !== undefined || retrying)}
    <div class="timeline__notice" bind:this={notice}>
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
    text={TEXT}
    onreveal={reveal}
    end={original === undefined ? undefined : originalEnd}
>
    {#snippet empty()}
        <p class="timeline__message">{emptyText}</p>
    {/snippet}

    {#each pinnedStatuses as status (status.id)}
        <li class="timeline__item">
            <ThreadStatus {status} showParent={false} pinned {now} />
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
            <ThreadStatus
                {status}
                joinAbove={joins[i]}
                joinBelow={joins[i + 1] ?? false}
                {now}
            />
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

    /* A sheet without side padding sets `--timeline-message-inset`. */
    .timeline__notice,
    .timeline__message {
        padding-inline: var(--timeline-message-inset, 0);
    }

    .timeline__message {
        margin: 0;
        color: var(--muted);
    }
}
</style>
