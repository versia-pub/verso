<script lang="ts">
import MessageCircleX from "@lucide/svelte/icons/message-circle-x";
import { tick, untrack } from "svelte";
import { afterNavigate } from "$app/navigation";
import type { TransitionConfig } from "svelte/transition";
import type { Status } from "../../api/mod.ts";
import { usePageTopBar } from "../../app/page-top-bar.svelte.ts";
import { PageLoad } from "../../load/page-load.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import CheckFailed from "../../ui/check-failed.svelte";
import LoginPrompt from "../../ui/login-prompt.svelte";
import { reveal } from "../../ui/motion.ts";
import NotFound from "../../ui/not-found.svelte";
import PagePanel from "../../ui/page-panel.svelte";
import { pageScroll } from "../../ui/page-scroll.svelte.ts";
import PageStatus from "../../ui/page-status.svelte";
import SkeletonPost from "../../ui/skeleton/skeleton-post.svelte";
import SkeletonRows from "../../ui/skeleton/skeleton-rows.svelte";
import { compactCount } from "../../ui/status/labels.ts";
import { nameOf } from "../../ui/status/name.ts";
import { joinsAbove, parentDeleted } from "../../ui/status/thread.ts";
import { readState } from "../timeline/access.ts";
import { pendingOf } from "../status/app-status.ts";
import ThreadStatus from "../status/thread-status.svelte";
import GoneRow from "./gone-row.svelte";
import ReplyRow from "./reply-row.svelte";
import SkeletonReplyRow from "./skeleton-reply-row.svelte";
import {
    cachedThread,
    cacheThread,
    gapsAbove,
    loadThread,
    phaseMessage,
    phaseOf,
    replyPlaceholders,
    shownThread,
    withReplies,
} from "./thread.ts";

type Props = {
    /** The id of the status the page is about. */
    id: string;
};

let { id }: Props = $props();

const app = useApp();
usePageTopBar(() => ({ title: "Post" }));

const access = $derived(readState(app));
// The part from the opened post down.
let main = $state<HTMLElement>();
// Whether the last Retry was for the replies, as the post was there.
let repliesOnly = false;
// The id whose opened post was on screen when its thread was requested, so its replies fade in.
let lateFor: string | undefined;
// Where the opened post was when the latest thread came in.
let before: number | undefined;

// Loads the thread when the page opens and again each time a post is taken, which may have added a
// reply.
const load = new PageLoad({
    key: () => {
        void app.outbox.posted;

        return access === "ready" && app.client !== undefined && app.store !== undefined
            ? id
            : undefined;
    },
    scope: () => app.store,
    load: async (key, signal) => {
        const { client, store } = app;
        if (client === undefined || store === undefined) return undefined;

        const late = main !== undefined;
        const result = await loadThread(client, store.store, key, signal);
        if (result === undefined || signal.aborted) return result;

        cacheThread(store, result);
        before = main?.getBoundingClientRect().top;
        lateFor = late ? key : undefined;

        return result;
    },
    // A thread seen before shows as it was, so going back can restore the scroll.
    cached: (key) => (app.store === undefined ? undefined : cachedThread(app.store, key)),
    // A refresh leaves the page where the viewer has it.
    onload: (_, first, signal) => {
        const from = before;
        if (!first) return;

        void tick().then(() => {
            if (!signal.aborted) holdFocal(from);
        });
    },
    onrefreshfail: () => {
        const failed = id;
        app.toasts.show("Couldn’t refresh the thread.", "error", {
            label: "Retry",
            run: () => {
                if (id === failed) load.retry();
            },
        });
    },
});
const thread = $derived(load.loaded?.value);

const cached = $derived(app.store?.status(id) !== undefined);
const shown = $derived(shownThread(id, thread, cached));
const phase = $derived(phaseOf(id, thread, cached, load.problem));
const shows = $derived(
    access === "ready" ? phase : access === "loading" ? "post-loading" : access,
);
const lookup = (ids: readonly string[]) => ids.flatMap((each) => app.store?.status(each) ?? []);
const ancestors = $derived(lookup(shown?.ancestors ?? []));
const pending = $derived(pendingOf(app));
const pendingById = $derived(new Map(pending.map((post) => [post.status.id, post])));
// The viewer's replies, which the loaded thread may not have yet.
const extra = $derived([
    ...pending.map((post) => post.status),
    ...lookup(app.outbox.replies),
]);
const rest = $derived(
    withReplies(lookup(shown === undefined ? [] : [shown.focal, ...shown.descendants]), extra),
);
const statuses = $derived([...ancestors, ...rest]);
// The post the page is about has no line down to its first reply, which sits under its larger body.
const joins = $derived(
    joinsAbove(statuses).map((joined, i) => joined && statuses[i - 1]?.id !== id),
);
const focal = $derived(statuses.find((status) => status.id === id));
// None once the opened post is deleted, which leaves the replies.
const opened = $derived(focal === undefined ? 0 : 1);
const replies = $derived(rest.slice(opened));
// Until the thread is there, nobody knows what is missing from it.
const gaps = $derived(
    thread?.focal === id && focal !== undefined ? gapsAbove([...ancestors, focal]) : [],
);
const earlier = $derived(ancestors.length > 0 || gaps.includes(true));
// Room above a reply shown before its ancestors, so it starts at the top and they come in above it.
const roomAbove = $derived(
    thread?.focal !== id && phase !== "replies-failed" && ancestors.length === 0 &&
        focal !== undefined && (focal.in_reply_to_id !== null || parentDeleted(focal)),
);
const missing = $derived(shows === "missing");
const title = $derived(
    missing ? "Post not found" : focal === undefined ? "Post" : `Post by ${nameOf(focal.account)}`,
);

const message = $derived(phaseMessage(shows));
// Nothing of the post to show yet, so its shape stands in.
const postLoading = $derived(shows === "post-loading");
const repliesLoading = $derived(shows === "replies-loading");
// The number beside the reply icon, which has none for replies that only some people can see.
const replyCount = $derived(shows === "ready" ? focal?.replies_count ?? 0 : 0);
// The viewer's own replies show already.
const awaited = $derived(
    repliesLoading ? replyPlaceholders((focal?.replies_count ?? 0) - extra.length) : 0,
);

// Replies that arrive after the opened post fade in. It and the ancestors don't. It runs as
// `|global`, as the first replies come with the block around their list.
const arrive = (node: Element, reply: boolean): TransitionConfig =>
    reply && lateFor === id ? reveal(node) : { duration: 0 };

// Puts the opened post at `from`, where it was before the ancestors came in, or else at the top of
// the page, under the bar or the phone's top bar, so no part of the post above it shows.
const holdFocal = (from: number | undefined): void => {
    const to = main?.getBoundingClientRect().top;
    if (to === undefined) return;

    if (from === undefined) main?.scrollIntoView({ block: "start", behavior: "instant" });
    else pageScroll.scrollBy(to - from);
};

// When the room shows, and again after a navigation has scrolled to the top, which going back or
// forward does only without a place to return to.
$effect(() => {
    if (roomAbove && main !== undefined) untrack(() => holdFocal(undefined));
});
afterNavigate(({ type, from, to }) => {
    // Kit's types say otherwise, but `url` is null on the first load.
    const moved = from?.url?.pathname !== to?.url?.pathname;
    const toTop = type !== "popstate" || pageScroll.top === 0;
    if (toTop && moved && roomAbove) holdFocal(undefined);
});
</script>

{#snippet row(status: Status, i: number)}
    <li
    class="thread__item"
    class:thread__item--bare={joins[i] || i === 0 || i < ancestors.length + opened}
    in:arrive|global={i > ancestors.length && !extra.some(({ id }) => id === status.id)}
>
    <ThreadStatus
        {status}
        joinAbove={joins[i] || gaps[i]}
        joinBelow={joins[i + 1] || gaps[i + 1]}
        showParent={false}
        focal={status.id === id}
        replyShown={status.in_reply_to_id !== id && !(status.id === id && roomAbove)}
        pending={pendingById.get(status.id)}
    />
    {#if status.id === id && app.session.signedIn && !pendingById.has(status.id)}
        <ReplyRow {status} />
    {/if}
</li>
{/snippet}

<PagePanel
    class="thread-page"
    title={missing ? title : "Post"}
    barTitle={missing ? "Post" : undefined}
    tabTitle={title}
    back={{ href: "/", label: "Back", history: true }}
>
    {#if access === "ready" && !missing && shown !== undefined}
        {#if roomAbove}
            <div class="thread__room"></div>
        {:else if earlier}
            <ol class="thread__list rows" tabindex="-1" aria-label="Earlier posts">
                {#each ancestors as status, i (status.id)}
                    {#if gaps[i]}
                        <GoneRow />
                    {/if}
                    {@render row(status, i)}
                {/each}
                {#if gaps[ancestors.length]}
                    <GoneRow />
                {/if}
            </ol>
        {/if}
        <div class="thread__main" class:thread__main--below={roomAbove || earlier} bind:this={main}>
            <ol class="thread__list rows" tabindex="-1" aria-label="This post">
                {#each rest.slice(0, opened) as status (status.id)}
                    {@render row(status, ancestors.length)}
                {/each}
            </ol>
            {#if replies.length > 0}
                {#if replyCount > 0}
                    <h2 class="thread__heading group-label" in:arrive|global={true}>
                        {compactCount(replyCount)} {replyCount === 1 ? "reply" : "replies"}
                    </h2>
                {/if}
                <ol class="thread__list rows" tabindex="-1" aria-label="Replies">
                    {#each replies as status, i (status.id)}
                        {@render row(status, ancestors.length + opened + i)}
                    {/each}
                </ol>
            {/if}
            <!-- Inside, as what follows a `--below` part starts past the window. -->
            {#if awaited > 0}
                <!-- The fade says that more follows, which one or two rows stand for in full. -->
                <SkeletonRows
                    count={awaited}
                    --skeleton-mask={awaited < 3 ? "none" : undefined}
                >
                    {#snippet row(index)}
                        <SkeletonPost {index} />
                    {/snippet}
                </SkeletonRows>
            {/if}
        </div>
    {:else if postLoading}
        <SkeletonRows count={4} bareFirst>
            {#snippet row(index)}
                {#if index === 0}
                    <SkeletonPost focal />
                    {#if app.session.signedIn}
                        <SkeletonReplyRow />
                    {/if}
                {:else}
                    <SkeletonPost index={index - 1} />
                {/if}
            {/snippet}
        </SkeletonRows>
    {/if}
    <PageStatus
        {message}
        quiet={postLoading || repliesLoading}
        failed={shows === "post-failed"
            ? "Couldn’t load the post."
            : shows === "replies-failed"
            ? "Couldn’t load the replies."
            : undefined}
        line={shows === "replies-failed"}
        onretry={() => {
            repliesOnly = shows === "replies-failed";
            load.retry();
        }}
        next={() => {
            const reply = main?.querySelectorAll<HTMLElement>(".thread__item")[1];

            return (repliesOnly ? reply : undefined) ?? main?.querySelector("ol");
        }}
    >
        {#if shows === "login"}
            <LoginPrompt
                title="Log in to see posts"
                hint="This server only shows posts to people who are logged in."
            />
        {:else if shows === "failed"}
            <CheckFailed message="Couldn’t load the post." alert={false} />
        {:else if missing}
            <NotFound icon={MessageCircleX} {title} restricted />
        {:else if shows === "ready"}
            <span class="visually-hidden">Thread loaded</span>
        {/if}
    </PageStatus>
</PagePanel>

<style>
@layer components {
    /* Nothing to divide the first row from, and the line between two avatars replaces the divider. */
    .thread__item--bare {
        border-top: 0;
    }

    .thread__heading {
        padding: var(--space-3) var(--post-inset) 0;
        border-top: var(--line) solid var(--border);
    }

    /* The heading draws the line above the replies. */
    .thread__heading + .thread__list > :global(:first-child) {
        border-top: 0;
    }

    /* Without a row or a skeleton below to draw the line under it. */
    .thread__main > .thread__list:last-child > .thread__item:last-child :global(.reply-row) {
        border-bottom: var(--line) solid var(--border);
    }

    /* The reply row draws the line above a failure. Without one at the end, the failure does. */
    .thread__main:not(:has(> .thread__list:last-child > .thread__item:last-child :global(.reply-row))) + :global(.page-status .error-state--line) {
        border-top: var(--line) solid var(--border);
    }

    .thread__main :global(.skeleton-rows__row + .skeleton-rows__row) {
        border-top: 0;
    }

    /* Inset, so the panel doesn't clip the ring after focus lands here. */
    .thread__list:focus-visible {
        border-radius: var(--radius-lg);
        outline-offset: calc(-1 * var(--focus-width));
    }

    /* Enough to scroll the opened post up past the panel's top edge and the top bar. */
    .thread__room {
        height: calc(var(--size-top-bar) + var(--space-6));
    }

    /* The lists here, the replies' skeleton too, follow other content and not the bar. */
    .thread__main {
        --first-divider: initial;
    }

    @media (width >= 43.75em) {
        /* Right under the bar, without the room that the scroll padding leaves for a focus ring. */
        .thread__main {
            scroll-margin-block-start: calc(-1 * var(--ring-room));
        }

        /* Room to scroll the opened post up to where it sits without ancestors: as tall as what
           shows under the bar. */
        .thread__main--below {
            min-height: calc(var(--app-shell-height) - var(--size-bar) - 2 * var(--line));
        }
    }

    @media (width < 43.75em) {
        /* Room to scroll the opened post up to where it sits without ancestors. */
        .thread__main--below {
            min-height: calc(100dvh - var(--size-top-bar));
        }
    }
}
</style>
