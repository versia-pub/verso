<script lang="ts">
import type { HTMLAttributes } from "svelte/elements";
import { useApp } from "../../ui/app-context.ts";
import TimelineSwitcher from "../../ui/timeline-switcher.svelte";
import { searchAccess } from "../search/access.ts";
import SearchBar from "../search/search-bar.svelte";

type Props = HTMLAttributes<HTMLDivElement> & {
    /** The href of the timeline on the page. */
    current: string;
};

let { current, ...rest }: Props = $props();

const app = useApp();
</script>

<div {...rest} class="timeline-header">
    <TimelineSwitcher {current} />
    {#if searchAccess(app) === "ready"}
        <SearchBar />
    {/if}
</div>
<style>
@layer components {
    /* The switcher's text and the magnifier are on the posts' edges, and their buttons hang
       outside the bar's padding. A container, as the search's field is sized by it. */
    .timeline-header {
        container-type: inline-size;
        display: flex;
        flex: 1;
        align-items: center;
        min-inline-size: 0;
        margin-inline: calc(-1 * var(--space-3))
            calc(var(--space-2) - (var(--size-target) - 20px) / 2);
    }
}
</style>
