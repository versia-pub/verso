<script lang="ts">
import { readState } from "../lib/features/timeline/access.ts";
import type { TimelineKind } from "../lib/features/timeline/sources.ts";
import TimelineHeader from "../lib/features/timeline/timeline-header.svelte";
import TimelinePage from "../lib/features/timeline/timeline-page.svelte";
import { useApp } from "../lib/ui/app-context.ts";
import Sheet from "../lib/ui/sheet.svelte";
import Skeleton from "../lib/ui/skeleton/skeleton.svelte";
import SkeletonBar from "../lib/ui/skeleton/skeleton-bar.svelte";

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
        <div class="welcome-inset">
            {@render welcome()}
        </div>
    {:else if state === "waiting"}
        <div class="welcome-inset">
    <Skeleton --skeleton-mask="none">
        <div class="welcome">
            <div class="welcome__title">
                <SkeletonBar width="11rem" />
            </div>
            <div class="welcome__text">
                <SkeletonBar width="75%" />
            </div>
        </div>
    </Skeleton>
</div>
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
    /* The timeline's sheet has no side padding, and none at the top on a phone. */
    .welcome-inset {
        padding: 0 var(--space-2) var(--space-2);

        @media (width < 43.75em) {
            padding-block-start: var(--space-2);
        }
    }

    .welcome {
        /* Its text lines up with the posts'. */
        padding: var(--space-3) calc(var(--post-inset) - var(--space-2));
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
