<script lang="ts">
import TimelinePage from "../../../lib/features/timeline/timeline-page.svelte";
import type { TimelineKind } from "../../../lib/features/timeline/sources.ts";

const timeline: TimelineKind = { kind: "federated" };
</script>

<TimelinePage {timeline} title="Federated" current="/explore/federated" />
