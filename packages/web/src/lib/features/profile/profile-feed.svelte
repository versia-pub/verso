<script lang="ts">
import { untrack } from "svelte";
import type { Account } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import { originalUrl } from "../../ui/original.ts";
import Timeline from "../timeline/timeline.svelte";
import {
    feedName,
    loader,
    openFeed,
    pinnedFeedName,
    pinnedLoader,
    type ProfileTab,
} from "./sources.ts";
import { TAB_EMPTY } from "./tabs.ts";

type Props = {
    account: Account;
    tab: ProfileTab;
};

let { account, tab }: Props = $props();

const app = useApp();

// The store's feeds aren't reactive, so asking again can't loop.
const feed = $derived.by(() => {
    const { client, store } = app;
    if (client === undefined || store === undefined) return undefined;

    return store.feed(feedName(account.id, tab), loader(client, account, tab));
});
// Only the posts tab shows the pinned posts, which are above its other posts.
const pinned = $derived.by(() => {
    const { client, store } = app;
    if (tab !== "posts" || client === undefined || store === undefined) return undefined;

    return store.feed(pinnedFeedName(account.id), pinnedLoader(client, account.id));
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
    emptyText={TAB_EMPTY[tab]}
    --timeline-message-inset="var(--post-inset)"
/>
    {/key}
{/if}
