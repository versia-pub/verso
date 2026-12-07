<script lang="ts">
import type { Snippet } from "svelte";
import { untrack } from "svelte";
import { can } from "../../access/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import Sheet from "../../ui/sheet.svelte";
import { feedName, loader, subscription, type TimelineKind } from "./sources.ts";
import Timeline from "./timeline.svelte";

type Props = {
    /** Which timeline to show. Pass the same object while it stays the same timeline. */
    timeline: TimelineKind;
    /** The page's name, which is its heading for assistive technology and its tab's title. */
    title: string;
    /** The row above the statuses. */
    header: Snippet;
};

let { timeline, title, header }: Props = $props();

const app = useApp();
const { session } = app;

const name = $derived(feedName(timeline));
const canRead = $derived(
    session.signedIn ||
        can("read:note", undefined, app.instance?.configuration.permissions.anonymous ?? []),
);
const waiting = $derived(session.loading || (!session.signedIn && app.instance === undefined));
// The store's feeds aren't reactive, so asking again can't loop.
const feed = $derived.by(() => {
    const { client, store } = app;
    if (client === undefined || store === undefined) return undefined;

    return store.feed(name, loader(timeline, client));
});

// Streams the timeline's new statuses into its feed while the page is open.
$effect(() => {
    const { live, client, store } = app;
    const stream = subscription(timeline);
    if (live === undefined || client === undefined || store === undefined || stream === undefined) {
        return;
    }

    return live.live.subscribe(stream, {
        statuses: store.store.feed(name, loader(timeline, client)),
    });
});

// Nothing fed the feed while the page was away. Home's stream stays open across pages.
$effect(() => {
    if (feed === undefined || subscription(timeline) === undefined) return;

    untrack(() => {
        if (feed.ids.length > 0) void feed.catchUp();
    });
});
</script>

<svelte:head>
    <title>{title} - Verso</title>
</svelte:head>

<Sheet {title} hideTitle aria-busy={waiting}>
    {#if waiting}
        <p>Loading</p>
    {:else if !canRead}
        <p>Log in to see posts.</p>
        <Button variant="soft" onclick={() => session.login(location.pathname + location.search)}>Log in</Button>
    {:else}
        {@render header()}
        {#if feed !== undefined && app.store !== undefined}
            {#key feed}
                <Timeline
                    {feed}
                    store={app.store}
                    domain={app.instance?.domain ?? location.host}
                    actions={app.actions}
                    toast={(message) => app.toasts.show(message)}
                    emptyText={timeline.kind === "home" ? undefined : "No posts here yet."}
                />
            {/key}
        {:else}
            <p>Loading</p>
        {/if}
    {/if}
</Sheet>
