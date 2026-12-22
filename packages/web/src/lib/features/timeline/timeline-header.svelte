<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import { usePageTopBar } from "../../app/page-top-bar.svelte.ts";
import TimelineSwitcher from "../../ui/timeline-switcher.svelte";

type Props = HTMLAttributes<HTMLDivElement> & {
    /** The href of the timeline on the page. */
    current: string;
};

let { current, ...rest }: Props = $props();

usePageTopBar(() => ({ timeline: current }));
</script>

<!-- On phones the switcher is in the top bar instead. -->
<div {...rest} class="timeline-header">
    <TimelineSwitcher {current} />
</div>

<style>
@layer components {
    .timeline-header {
        display: flex;
        padding: 0 var(--space-2) var(--space-2);
    }

    @media (width < 43.75em) {
        .timeline-header {
            display: none;
        }
    }
}
</style>
