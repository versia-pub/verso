<script lang="ts">
import { readState } from "../lib/features/timeline/access.ts";
import type { TimelineKind } from "../lib/features/timeline/sources.ts";
import TimelineHeader from "../lib/features/timeline/timeline-header.svelte";
import TimelinePage from "../lib/features/timeline/timeline-page.svelte";
import Welcome from "../lib/features/timeline/welcome.svelte";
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

{#snippet welcomeAndHeader()}
    {#if instance !== undefined || state === "waiting"}
        <Welcome {instance} />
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
    <Sheet {title} hideTitle flush>
    <Welcome {instance} closed />
</Sheet>
{:else}
    <TimelinePage timeline={local} {title} header={welcomeAndHeader} />
{/if}
