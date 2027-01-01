<script lang="ts">
import { readState } from "../lib/features/timeline/access.ts";
import type { TimelineKind } from "../lib/features/timeline/sources.ts";
import TimelinePage from "../lib/features/timeline/timeline-page.svelte";
import Welcome from "../lib/features/timeline/welcome.svelte";
import { useApp } from "../lib/ui/app-context.ts";
import PagePanel from "../lib/ui/page-panel.svelte";

const app = useApp();
const { session } = app;

const home: TimelineKind = { kind: "home" };
const local: TimelineKind = { kind: "local" };

const instance = $derived(app.instance);
const state = $derived(readState(app));
const title = $derived(instance === undefined ? "Home" : `Welcome to ${instance.title}`);
</script>

{#snippet welcome()}
    {#if instance !== undefined || state === "loading"}
        <Welcome {instance} />
    {/if}
{/snippet}

{#if session.expectsSignedIn}
    <TimelinePage timeline={home} title="Home" current="/" />
{:else if state === "login"}
    <PagePanel {title} barTitle={instance?.title}>
    <Welcome {instance} closed />
</PagePanel>
{:else}
    <TimelinePage timeline={local} {title} current="/explore/local" intro={welcome} />
{/if}
