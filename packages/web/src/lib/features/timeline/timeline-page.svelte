<script lang="ts">
import type { ComponentProps, Snippet } from "svelte";
import { untrack } from "svelte";
import { navigating } from "$app/state";
import { type Refresh, usePageRefresh } from "../../app/page-refresh.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import CheckFailed from "../../ui/check-failed.svelte";
import EmptyState from "../../ui/empty-state.svelte";
import LoginPrompt from "../../ui/login-prompt.svelte";
import PagePanel from "../../ui/page-panel.svelte";
import { pendingOf } from "../status/app-status.ts";
import { readState } from "./access.ts";
import { emptyOf } from "./empty.ts";
import { follow, openTimeline } from "./follow.ts";
import { feedName, loader, type TimelineKind } from "./sources.ts";
import Timeline from "./timeline.svelte";
import TimelineHeader from "./timeline-header.svelte";
import TimelineSkeleton from "./timeline-skeleton.svelte";
import TimelineTopBar from "./timeline-top-bar.svelte";

type Props = {
    /** Which timeline to show. Pass the same object while it stays the same timeline. */
    timeline: TimelineKind;
    /** The page's name, which is its heading and its tab's title. */
    title: string;
    /** The timeline's href, for one of those the switcher offers, which then replaces the title. */
    current?: string;
    /** What comes above the statuses. */
    intro?: Snippet;
    /** Says there are no statuses in place of the timeline's own words. */
    empty?: ComponentProps<typeof EmptyState>;
    /** Gets what the page shows besides the posts, as part of its refresh. Keep it the same function. */
    onrefresh?: Refresh;
};

let { timeline, title, current, intro, empty, onrefresh }: Props = $props();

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

{#snippet bar()}
    {#if current !== undefined}
        <TimelineHeader {current} />
    {/if}
{/snippet}

{#if current !== undefined}
    <TimelineTopBar {current} />
{/if}

<PagePanel
    class="timeline-page"
    {title}
    bar={current === undefined || state === "login" ? undefined : bar}
>
    {@render intro?.()}

    {#if state === "login"}
        <LoginPrompt
            title="Log in to see posts"
            hint="This server only shows posts to people who are logged in."
        />
    {:else if state === "failed"}
        <CheckFailed message="Couldn’t load posts." />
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
</PagePanel>

<style>
@layer components {
    /* A long tag wraps, as it is nowhere else on the page in full. */
    :global(.timeline-page .page-panel__title) {
        overflow-wrap: anywhere;
        white-space: normal;
    }

    /* Posts under other content need their first line. */
    :global(section.timeline-page:has(.welcome, .members-line)) {
        --first-divider: initial;
    }
}
</style>
