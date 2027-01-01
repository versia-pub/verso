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
    /* The arrow and the field are on the posts' edges, and the buttons hang outside the bar's
       padding. A container, as the field is sized by it. */
    .search-line {
        container-type: inline-size;
        display: flex;
        flex: 1;
        align-items: center;
        justify-content: space-between;
        min-inline-size: 0;
        margin-inline: calc(-1 * (var(--size-control) - 20px) / 2)
            calc(var(--space-2) - (var(--size-target) - 20px) / 2);
    }
}
</style>
