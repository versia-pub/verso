<script lang="ts">
import Spinner from "../../ui/spinner.svelte";

type Props = {
    /** The server a lookup is asking. */
    host: string;
};

let { host }: Props = $props();

let mounted = $state(false);

// The region exists empty first, so a screen reader announces the text when it arrives.
$effect(() => {
    mounted = true;
});
</script>

<div class="search-looking" role="status">
    {#if mounted}
        <span class="search-looking__spinner"><Spinner size={20} /></span>
        <p class="search-looking__text">Looking on <bdi>{host}</bdi>…</p>
    {/if}
</div>

<style>
@layer components {
    /* Its lines are the ones that the rows around it lie on. */
    .search-looking {
        display: flex;
        align-items: center;
        gap: var(--post-gap);
        min-height: var(--size-row);
        margin-block-end: calc(-1 * var(--line));
        padding-inline: var(--post-inset);
        border-block: var(--line) solid var(--border);
    }

    /* As wide as an avatar, so the text is on the names' edge. */
    .search-looking__spinner {
        display: flex;
        flex: none;
        justify-content: center;
        inline-size: var(--post-avatar);
        color: var(--muted);
    }

    .search-looking__text {
        min-width: 0;
        margin: 0;
        font-size: var(--text-md);
        font-weight: 600;
        overflow-wrap: anywhere;
    }
}
</style>
