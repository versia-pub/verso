<script lang="ts">
import type { Snippet } from "svelte";
import { untrack } from "svelte";
import { useApp } from "../../ui/app-context.ts";
import { brandIcon } from "../../ui/brand.ts";
import Sheet from "../../ui/sheet.svelte";
import { readState } from "./access.ts";
import { catchUpOnReturn, follow } from "./follow.ts";
import { feedName, loader, type TimelineKind } from "./sources.ts";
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

const name = $derived(feedName(timeline));
const state = $derived(readState(app));
// The store's feeds aren't reactive, so asking again can't loop.
const feed = $derived.by(() => {
    const { client, store } = app;
    if (client === undefined || store === undefined) return undefined;

    return store.feed(name, loader(timeline, client));
});

// Streams the timeline's new statuses into its feed while the page is open.
$effect(() => {
    const { live, client, store } = app;
    if (live === undefined || client === undefined || store === undefined) return;

    return follow(timeline, live.live, store.store, client);
});

// Nothing fed the feed while the page was away. Home's stream stays open across pages.
$effect(() => {
    if (feed === undefined) return;

    untrack(() => catchUpOnReturn(timeline, feed));
});
</script>

<svelte:head>
    <title>{title} - Verso</title>
</svelte:head>

<Sheet {title} hideTitle aria-busy={state === "waiting"}>
    {#if state === "waiting"}
        <p>Loading posts…</p>
    {:else if state === "failed"}
        <p>Couldn't load posts.</p>
    {:else if state === "login"}
        <p>Log in to see posts.</p>
    {:else}
        {@render header()}
        {#if feed !== undefined && app.store !== undefined}
            {#key feed}
                <Timeline
                    {feed}
                    store={app.store}
                    domain={app.instance?.domain ?? location.host}
                    instanceIcon={app.instance && brandIcon(app.instance.icon)}
                    actions={app.actions}
                    lookup={app.lookup}
                    onreply={app.session.signedIn
                    ? (status) => app.composer.open({ replyTo: status })
                    : undefined}
                    viewerId={app.session.currentId}
                    toast={(message) => app.toasts.show(message, "error")}
                    emptyText={timeline.kind === "home" ? undefined : "No posts here yet."}
                />
            {/key}
        {:else}
            <p>Loading posts…</p>
        {/if}
    {/if}
</Sheet>
