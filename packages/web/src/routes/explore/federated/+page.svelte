<script lang="ts">
import TimelineHeader from "../../../lib/features/timeline/timeline-header.svelte";
import TimelinePage from "../../../lib/features/timeline/timeline-page.svelte";
import type { TimelineKind } from "../../../lib/features/timeline/sources.ts";

const timeline: TimelineKind = { kind: "federated" };
</script>

<TimelinePage {timeline} title="Federated">
    {#snippet header()}
        <TimelineHeader current="/explore/federated" />
    {/snippet}
</TimelinePage>
