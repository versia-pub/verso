<script lang="ts">
import TimelineHeader from "../../../lib/features/timeline/timeline-header.svelte";
import TimelinePage from "../../../lib/features/timeline/timeline-page.svelte";
import type { TimelineKind } from "../../../lib/features/timeline/sources.ts";

const timeline: TimelineKind = { kind: "local" };
</script>

<TimelinePage {timeline} title="Local">
    {#snippet header()}
        <TimelineHeader current="/explore/local" />
    {/snippet}
</TimelinePage>
