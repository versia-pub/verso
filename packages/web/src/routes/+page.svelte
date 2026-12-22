<script lang="ts">
import { readState } from "../lib/features/timeline/access.ts";
import type { TimelineKind } from "../lib/features/timeline/sources.ts";
import TimelineHeader from "../lib/features/timeline/timeline-header.svelte";
import TimelinePage from "../lib/features/timeline/timeline-page.svelte";
import { useApp } from "../lib/ui/app-context.ts";
import Sheet from "../lib/ui/sheet.svelte";

const app = useApp();
const { session } = app;

const home: TimelineKind = { kind: "home" };
const local: TimelineKind = { kind: "local" };

const instance = $derived(app.instance);
const state = $derived(readState(app));
const title = $derived(instance === undefined ? "Home" : `Welcome to ${instance.title}`);
</script>

{#snippet homeHeader()}
    <TimelineHeader current="/" />
{/snippet}

{#snippet welcome()}
    <div class="welcome">
    <p class="welcome__title">Welcome to {instance?.title ?? "Verso"}</p>
    <p class="welcome__text">
            {instance?.description || "Posts from people on this server."}
        </p>
</div>
{/snippet}

{#snippet welcomeAndHeader()}
    {#if instance !== undefined}
        {@render welcome()}
    {/if}
    <TimelineHeader current="/explore/local" />
{/snippet}

<svelte:head>
    {#if state === "login"}
        <title>{title} - Verso</title>
    {/if}
</svelte:head>

{#if session.expectsSignedIn}
    <TimelinePage timeline={home} title="Home" header={homeHeader} />
{:else if state === "login"}
    <Sheet {title}>
        {@render welcome()}
    </Sheet>
{:else}
    <TimelinePage timeline={local} {title} header={welcomeAndHeader} />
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
