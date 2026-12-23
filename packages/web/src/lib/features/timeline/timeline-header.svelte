<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import { usePageTopBar } from "../../app/page-top-bar.svelte.ts";
import { timelineEntries } from "../../routes/timelines.ts";
import { useApp } from "../../ui/app-context.ts";
import TimelineSwitcher from "../../ui/timeline-switcher.svelte";
import { readState } from "./access.ts";
import TimelineName from "./timeline-name.svelte";

type Props = HTMLAttributes<HTMLDivElement> & {
    /** The href of the timeline on the page. */
    current: string;
};

let { current, ...rest }: Props = $props();

const app = useApp();

// Every timeline would show the same login prompt, so there is nothing to switch to.
const login = $derived(readState(app) === "login");
const label = $derived(timelineEntries.find(({ href }) => href === current)?.label ?? "");

usePageTopBar(() => login ? { title: label, back: null } : { timeline: current });
</script>

{#if login}
    <TimelineName name={label} />
{:else}
    <!-- On phones the switcher is in the top bar instead. -->
    <div {...rest} class="timeline-header">
    <TimelineSwitcher {current} />
</div>
{/if}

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
