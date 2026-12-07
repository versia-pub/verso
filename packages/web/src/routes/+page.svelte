<script lang="ts">
import { MediaQuery } from "svelte/reactivity";
import type { Status } from "../lib/api/mod.ts";
import ComposerInline from "../lib/features/compose/composer-inline.svelte";
import { readState } from "../lib/features/timeline/access.ts";
import { feedName, loader, type TimelineKind } from "../lib/features/timeline/sources.ts";
import TimelinePage from "../lib/features/timeline/timeline-page.svelte";
import TimelineTabs from "../lib/features/timeline/timeline-tabs.svelte";
import { useApp } from "../lib/ui/app-context.ts";
import Sheet from "../lib/ui/sheet.svelte";

const app = useApp();
const { session } = app;
// The inline composer is only mounted where it is shown.
const wide = new MediaQuery("width >= 43.75em");

const home: TimelineKind = { kind: "home" };
const local: TimelineKind = { kind: "local" };

const instance = $derived(app.instance);
const state = $derived(readState(app));
// The timeline sets the title when there is one.
const heading = $derived(
    state === "waiting" || state === "failed"
        ? "Home"
        : state === "login"
        ? `Welcome to ${instance?.title}`
        : undefined,
);

// Shows the viewer's new post at the top of Home without waiting for the stream.
const posted = (status: Status): void => {
    const { client, store } = app;
    if (client === undefined || store === undefined) return;

    const id = store.store.addStatus(status);
    store.feed(feedName(home), loader(home, client)).prepend(id);
};
</script>

{#snippet tabs()}
    <TimelineTabs />
    {#if wide.current}
        {#key session.currentId}
            <ComposerInline onPosted={posted} />
        {/key}
    {/if}
{/snippet}

{#snippet welcome()}
    <div class="welcome">
    <p class="welcome__title">Welcome to {instance?.title ?? "Verso"}</p>
    <p class="welcome__text">
            {instance?.description || "Posts from people on this server."}
        </p>
</div>
{/snippet}

{#snippet welcomeAndTabs()}
    {@render welcome()}
    <TimelineTabs current="/explore/local" />
{/snippet}

<svelte:head>
    {#if heading !== undefined}
        <title>{heading} - Verso</title>
    {/if}
</svelte:head>

{#if state === "waiting"}
    <Sheet title="Home" aria-busy="true">
    <p>Loading posts…</p>
</Sheet>
{:else if session.signedIn}
    <TimelinePage timeline={home} title="Home" header={tabs} />
{:else if state === "failed"}
    <Sheet title="Home">
    <p>Couldn't load posts.</p>
</Sheet>
{:else if state === "ready"}
    <TimelinePage timeline={local} title="Welcome to {instance?.title}" header={welcomeAndTabs} />
{:else}
    <Sheet title="Welcome to {instance?.title}">{@render welcome()}</Sheet>
{/if}

<style>
@layer components {
    .welcome {
        margin-block-end: var(--space-2);
        padding: var(--space-3) var(--space-4);
        border-radius: var(--radius-md);
        background: var(--soft);
    }

    .welcome__title {
        margin: 0;
        font-family: var(--font-display);
        font-weight: 600;
    }

    .welcome__text {
        margin: var(--space-1) 0 0;
    }
}
</style>
