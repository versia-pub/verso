<script lang="ts">
import SkeletonAvatar from "../../ui/skeleton/skeleton-avatar.svelte";
import SkeletonBar from "../../ui/skeleton/skeleton-bar.svelte";
import SkeletonRows from "../../ui/skeleton/skeleton-rows.svelte";
import SearchLooking from "./search-looking.svelte";

type Props = {
    /** The server a lookup is asking, which the line above the one row to come names. */
    lookingOn?: string;
};

let { lookingOn }: Props = $props();
</script>

{#if lookingOn !== undefined}
    <SearchLooking host={lookingOn} />
{/if}

<SkeletonRows
    label={lookingOn === undefined ? "Searching…" : undefined}
    count={lookingOn === undefined ? 4 : 1}
>
    {#snippet row()}
        <div class="search-skeleton__person">
    <SkeletonAvatar />
    <div class="search-skeleton__lines">
        <SkeletonBar width="8rem" />
        <SkeletonBar width="6rem" />
        <SkeletonBar width="13rem" />
    </div>
</div>
    {/snippet}
</SkeletonRows>

<style>
@layer components {
    .search-skeleton__person {
        display: flex;
        gap: var(--post-gap);
        padding: var(--row-pad) var(--post-inset);
    }

    .search-skeleton__lines {
        flex: 1;
        min-width: 0;
        font-size: var(--text-meta);
    }
}
</style>
