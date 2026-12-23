<script lang="ts">
import { page } from "$app/state";
import { usePageTopBar } from "../../../lib/app/page-top-bar.svelte.ts";
import TimelineName from "../../../lib/features/timeline/timeline-name.svelte";
import TimelinePage from "../../../lib/features/timeline/timeline-page.svelte";
import type { TimelineKind } from "../../../lib/features/timeline/sources.ts";

const tag = $derived(page.params.name ?? "");
const timeline = $derived<TimelineKind>({ kind: "tag", tag });
const title = $derived(`#${tag}`);
usePageTopBar(() => ({ title }));
</script>

<TimelinePage {timeline} {title}>
    {#snippet header()}
        <TimelineName name={title} />
    {/snippet}
</TimelinePage>
