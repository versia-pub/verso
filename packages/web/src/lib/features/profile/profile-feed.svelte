<script lang="ts">
import { untrack } from "svelte";
import type { Account } from "../../api/mod.ts";
import { type Refresh, usePageRefresh } from "../../app/page-refresh.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import { originalUrl } from "../../ui/original.ts";
import Timeline from "../timeline/timeline.svelte";
import { TAB_EMPTY } from "./empty.ts";
import {
    feedName,
    loader,
    openFeed,
    pinnedFeedName,
    pinnedLoader,
    type ProfileTab,
} from "./sources.ts";

type Props = {
    account: Account;
    tab: ProfileTab;
    /** Loads the rest of the profile again, for a refresh of the tab. */
    onrefresh: Refresh;
};

let { account, tab, onrefresh }: Props = $props();

const app = useApp();

// The store's feeds aren't reactive, so asking again can't loop.
const feed = $derived.by(() => {
    const { client, store } = app;
    if (client === undefined || store === undefined) return undefined;

    return store.feed(feedName(account.id, tab), loader(client, account, tab), {
        keepsHidden: true,
    });
});
// Only the posts tab shows the pinned posts, which are above its other posts.
const pinned = $derived.by(() => {
    const { client, store } = app;
    if (tab !== "posts" || client === undefined || store === undefined) return undefined;

    return store.feed(pinnedFeedName(account.id), pinnedLoader(client, account.id), {
        parents: false,
        keepsHidden: true,
    });
});

// Reads the feeds and not `account`, which changes during a refresh and would end it early.
usePageRefresh(() => {
    const shown = feed;
    const pins = pinned;
    if (shown === undefined) return undefined;

    return async () => {
        // The order of pins isn't by id, so they are replaced, and their failure has its notice.
        const [missed, stale] = await Promise.all([
            shown.refresh(),
            onrefresh(),
            pins?.loadNewest(),
        ]);

        return missed ?? stale;
    };
});

// The list loads an empty feed as it shows, and openFeed leaves a feed that is loading alone.
$effect(() => {
    if (feed !== undefined) untrack(() => void openFeed(feed));
});

// A pin's place can change, so the pinned posts are replaced, not caught up.
$effect(() => {
    if (pinned === undefined) return;

    untrack(() => {
        if (!pinned.loading) void pinned.loadNewest();
    });
});
</script>

{#if feed !== undefined}
    {#key feed}
        <Timeline
    {feed}
    {pinned}
    original={originalUrl(account.url, location.origin)}
    empty={TAB_EMPTY[tab]}
/>
    {/key}
{/if}
