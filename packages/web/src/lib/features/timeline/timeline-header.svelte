<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import { page } from "$app/state";
import { usePageTopBar } from "../../app/page-top-bar.svelte.ts";
import { timelineLabel } from "../../routes/timelines.ts";
import { useApp } from "../../ui/app-context.ts";
import TimelineSwitcher from "../../ui/timeline-switcher.svelte";
import { searchAccess } from "../search/access.ts";
import SearchBar from "../search/search-bar.svelte";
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
const label = $derived(timelineLabel(current) ?? "");

const searches = $derived(searchAccess(app) === "ready");

usePageTopBar(() => login ? { title: label, back: null } : { timeline: current, search: searches });

// By the path, as `/` shows Local to visitors. It is already the next page's while this one leaves.
$effect(() => {
    const { pathname } = page.url;
    if (timelineLabel(pathname) !== undefined) app.search.timeline = pathname;
});
</script>

{#if login}
    <TimelineName name={label} />
{:else}
    <!-- On phones the switcher is in the top bar instead. -->
    <div {...rest} class="timeline-header">
    <TimelineSwitcher {current} />
    {#if searches}
        <SearchBar />
    {/if}
</div>
{/if}

<style>
@layer components {
    /* Above the posts and their sticky pill, for the search's drop-down. */
    .timeline-header {
        container-type: inline-size;
        position: relative;
        z-index: 3;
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
