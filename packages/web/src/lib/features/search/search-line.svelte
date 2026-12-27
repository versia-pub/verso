<script lang="ts">
import { usePageTopBar } from "../../app/page-top-bar.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import NavIcon from "../../ui/nav-icon.svelte";
import { backLabel } from "../lists/names.ts";
import SearchBar from "./search-bar.svelte";

const app = useApp();

usePageTopBar(() => ({ results: true }));
</script>

<!-- On phones the top bar has the arrow and the field. -->
<div class="search-line">
    <Button
        variant="icon"
        href={app.search.timeline}
        aria-label={backLabel(app.search.timeline, app.lists)}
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
        min-height: var(--size-row);
        /* The arrow and the field are on the posts' edges, and the buttons hang outside. */
        padding-inline:
            calc(var(--post-inset) - (var(--size-control) - 20px) / 2)
            calc(var(--post-inset) - (var(--size-target) - 20px) / 2);
    }

    @media (width < 43.75em) {
        .search-line {
            display: none;
        }
    }
}
</style>
