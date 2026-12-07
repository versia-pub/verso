<script lang="ts">
import { can } from "../lib/access/mod.ts";
import type { TimelineKind } from "../lib/features/timeline/sources.ts";
import TimelinePage from "../lib/features/timeline/timeline-page.svelte";
import TimelineTabs from "../lib/features/timeline/timeline-tabs.svelte";
import { useApp } from "../lib/ui/app-context.ts";
import Button from "../lib/ui/button.svelte";
import Sheet from "../lib/ui/sheet.svelte";

const app = useApp();
const { session } = app;

const home: TimelineKind = { kind: "home" };
const local: TimelineKind = { kind: "local" };

const instance = $derived(app.instance);
const waiting = $derived(session.loading || (!session.signedIn && instance === undefined));
const canRead = $derived(
    can("read:note", undefined, instance?.configuration.permissions.anonymous ?? []),
);
// The timeline sets the title when there is one.
const heading = $derived(
    waiting ? "Home" : !session.signedIn && !canRead ? `Welcome to ${instance?.title}` : undefined,
);
</script>

{#snippet tabs()}
    <TimelineTabs />
{/snippet}

{#snippet welcome()}
    <div class="welcome">
        {#if instance?.description}
            <p class="welcome__text">{instance.description}</p>
        {/if}
        <Button onclick={() => session.login(location.pathname + location.search)}>Log in</Button>
    </div>
{/snippet}

{#snippet welcomeAndTabs()}
    {@render welcome()}
    <TimelineTabs />
{/snippet}

<svelte:head>
    {#if heading !== undefined}
        <title>{heading} - Verso</title>
    {/if}
</svelte:head>

{#if waiting}
    <Sheet title="Home" aria-busy="true">
    <p>Loading</p>
</Sheet>
{:else if session.signedIn}
    <TimelinePage timeline={home} title="Home" header={tabs} />
{:else if canRead}
    <TimelinePage timeline={local} title="Welcome to {instance?.title}" header={welcomeAndTabs} />
{:else}
    <Sheet title="Welcome to {instance?.title}">{@render welcome()}</Sheet>
{/if}

<style>
@layer components {
    .welcome {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        margin-block-end: var(--space-2);
        padding: var(--space-3) var(--space-4);
        border-radius: var(--radius-md);
        background: var(--soft);
    }

    .welcome__text {
        margin: 0;
    }
}
</style>
