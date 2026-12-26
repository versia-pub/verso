<script lang="ts">
import type { ComponentProps, Snippet } from "svelte";
import { untrack } from "svelte";
import { navigating } from "$app/state";
import { type Refresh, usePageRefresh } from "../../app/page-refresh.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import EmptyState from "../../ui/empty-state.svelte";
import { failedEmpty } from "../../ui/empty.ts";
import LoginPrompt from "../../ui/login-prompt.svelte";
import { pendingOf } from "../status/app-status.ts";
import { readState } from "./access.ts";
import { emptyOf } from "./empty.ts";
import { follow, openTimeline } from "./follow.ts";
import { feedName, loader, type TimelineKind } from "./sources.ts";
import TimelineSheet from "./timeline-sheet.svelte";
import Timeline from "./timeline.svelte";
import TimelineSkeleton from "./timeline-skeleton.svelte";

type Props = {
    /** Which timeline to show. Pass the same object while it stays the same timeline. */
    timeline: TimelineKind;
    /** The page's name, which is its heading for assistive technology and its tab's title. */
    title: string;
    /** The row above the statuses. */
    header: Snippet;
    /** Says there are no statuses in place of the timeline's own words. */
    empty?: ComponentProps<typeof EmptyState>;
    /** Gets what the page shows besides the posts, as part of its refresh. Keep it the same function. */
    onrefresh?: Refresh;
};

let { timeline, title, header, empty, onrefresh }: Props = $props();

const app = useApp();

const name = $derived(feedName(timeline));
const state = $derived(readState(app));
// The store's feeds aren't reactive, so asking again can't loop.
const feed = $derived.by(() => {
    const { client, store } = app;
    if (client === undefined || store === undefined) return undefined;

    return store.feed(name, loader(timeline, client));
});

usePageRefresh(() => {
    const shown = feed;
    const besides = onrefresh;
    if (state !== "ready" || shown === undefined) return undefined;

    return async () => {
        const [posts, rest] = await Promise.all([shown.refresh(), besides?.()]);

        return posts ?? rest;
    };
});

// Streams the timeline's new statuses into its feed while the page is open.
$effect(() => {
    const { live, client, store } = app;
    if (live === undefined || client === undefined || store === undefined) return;

    return follow(timeline, live, store.store, client);
});

// Nothing fed the feed while the page was away. Home's stream stays open across pages.
$effect(() => {
    if (feed === undefined) return;

    untrack(() => openTimeline(timeline, feed, navigating.type === "popstate"));
});
</script>

<TimelineSheet {title} {header}>
    {#if state === "login"}
        <LoginPrompt
            title="Log in to see posts"
            hint="This server only shows posts to people who are logged in."
        />
    {:else if state === "failed"}
        <EmptyState {...failedEmpty("Couldn't load posts")} />
    {:else if state === "ready" && feed !== undefined && app.store !== undefined}
        {#key feed}
            <Timeline
                {feed}
                empty={empty ?? emptyOf(timeline)}
                pending={timeline.kind === "home" ? pendingOf(app) : undefined}
            />
        {/key}
    {:else}
        <TimelineSkeleton />
    {/if}
</TimelineSheet>
