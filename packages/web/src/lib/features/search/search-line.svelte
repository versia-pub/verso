<script lang="ts">
import { usePageTopBar } from "../../app/page-top-bar.svelte.ts";
import { timelineLabel } from "../../routes/timelines.ts";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import NavIcon from "../../ui/nav-icon.svelte";
import SearchBar from "./search-bar.svelte";

const app = useApp();

usePageTopBar(() => ({ results: true }));
</script>

<!-- On phones the top bar has the arrow and the field. -->
<div class="search-line">
    <Button
        variant="icon"
        href={app.search.timeline}
        aria-label="Back to {timelineLabel(app.search.timeline)}"
    >
        <NavIcon icon="arrow-left" />
    </Button>
    <SearchBar />
</div>

<style>
@layer components {
    /* Above the posts and their sticky pill, for the drop-down. */
    .search-line {
        container-type: inline-size;
        position: relative;
        z-index: 3;
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 0 var(--space-2) var(--space-2);
    }

    @media (width < 43.75em) {
        .search-line {
            display: none;
        }
    }
}
</style>
