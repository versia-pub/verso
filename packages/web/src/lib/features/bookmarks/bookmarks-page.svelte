<script lang="ts">
import Bookmark from "@lucide/svelte/icons/bookmark";
import { untrack } from "svelte";
import { navigating } from "$app/state";
import { usePageRefresh } from "../../app/page-refresh.svelte.ts";
import { usePageTopBar } from "../../app/page-top-bar.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import EmptyState from "../../ui/empty-state.svelte";
import { type Empty, failedEmpty } from "../../ui/empty.ts";
import LoginPrompt from "../../ui/login-prompt.svelte";
import { readState } from "../timeline/access.ts";
import TimelineName from "../timeline/timeline-name.svelte";
import TimelineSheet from "../timeline/timeline-sheet.svelte";
import TimelineSkeleton from "../timeline/timeline-skeleton.svelte";
import Timeline from "../timeline/timeline.svelte";
import { BOOKMARKS, bookmarksLoader, openBookmarks } from "./sources.ts";

const EMPTY: Empty = {
    icon: Bookmark,
    title: "No bookmarks yet",
    hint: "Posts you bookmark show up here. Only you can see them.",
};
const TITLE = "Bookmarks";

const app = useApp();
usePageTopBar(() => ({ title: TITLE, back: null }));

const signedOut = $derived(!app.session.loading && !app.session.signedIn);
const state = $derived(readState(app));
// The store's feeds aren't reactive, so asking again can't loop.
const feed = $derived.by(() => {
    const { client, store, session } = app;
    if (!session.signedIn || client === undefined || store === undefined) return undefined;

    // The server keeps the bookmarks of muted people's posts.
    return store.feed(BOOKMARKS, bookmarksLoader(client), { keepsHidden: true, requeues: true });
});

const statusOf = (id: string) => app.store?.status(id);

usePageRefresh(() => {
    const shown = feed;
    if (state !== "ready" || shown === undefined) return undefined;

    return () => shown.refresh();
});

// Before the rows render, so the dropped ones never flash. Kit holds `navigating` until they have.
$effect.pre(() => {
    const shown = feed;
    if (shown === undefined) return;

    untrack(() => void openBookmarks(shown, statusOf, navigating.type === "popstate"));
});
</script>

<TimelineSheet title={TITLE}>
    {#snippet header()}
        <TimelineName name={TITLE} />
    {/snippet}

    {#if signedOut}
        <LoginPrompt title="Log in to see your bookmarks" />
    {:else if state === "failed"}
        <EmptyState {...failedEmpty("Couldn't load your bookmarks")} />
    {:else if state === "ready" && feed !== undefined}
        {#key feed}
            <Timeline {feed} empty={EMPTY} />
        {/key}
    {:else}
        <TimelineSkeleton />
    {/if}
</TimelineSheet>
