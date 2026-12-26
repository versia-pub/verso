<script lang="ts">
import BackButton from "../../ui/back-button.svelte";
</script>

<div class="thread-header">
    <BackButton class="thread-header__back" href="/" label="Back" history size={20} />
    <!-- The page's hidden heading says this too. -->
    <p class="title" aria-hidden="true">Post</p>
</div>

<style>
@layer components {
    .thread-header {
        position: sticky;
        top: 0;
        z-index: 3;
        display: flex;
        align-items: center;
        gap: var(--space-2);
        height: var(--size-thread-header);
        background: var(--surface);
        /* Not a border, so it adds no height and covers the first row's top. */
        box-shadow: 0 1px var(--border);

        /* Forced colours drop shadows. */
        @media (forced-colors: active) {
            margin-block-end: -1px;
            border-block-end: 1px solid;
        }
    }

    /* Puts the arrow's stroke, a sixth of its 20px box in, on the posts' edge. */
    .thread-header :global(.thread-header__back) {
        margin-inline-start: calc(var(--post-inset) - (var(--size-target) - 20px) / 2 - 20px / 6);
        /* It sits in the page's scroll padding, so focus would scroll the page to clear it. */
        scroll-margin-block-start: calc(-1 * var(--size-thread-header));
    }

    /* The phone's top bar has the same. */
    @media (width < 43.75em) {
        .thread-header {
            display: none;
        }
    }

    /* Keeps a focused element, and the opened post scrolled to the top, clear of the header. */
    @media (width >= 43.75em) {
        :global(:root:has(.thread-header)) {
            scroll-padding-block-start: var(--size-thread-header);
        }
    }
}
</style>
