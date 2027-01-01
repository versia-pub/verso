<script lang="ts">
import TimelinePage from "../../../lib/features/timeline/timeline-page.svelte";
import type { TimelineKind } from "../../../lib/features/timeline/sources.ts";

const timeline: TimelineKind = { kind: "local" };
</script>

<TimelinePage {timeline} title="Local" current="/explore/local" />
