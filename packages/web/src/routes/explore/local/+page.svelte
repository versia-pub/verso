<script lang="ts">
import TimelinePage from "../../../lib/features/timeline/timeline-page.svelte";
import TimelineTabs from "../../../lib/features/timeline/timeline-tabs.svelte";
import type { TimelineKind } from "../../../lib/features/timeline/sources.ts";

const timeline: TimelineKind = { kind: "local" };
</script>

<TimelinePage {timeline} title="Local">
    {#snippet header()}
        <TimelineTabs />
    {/snippet}
</TimelinePage>
