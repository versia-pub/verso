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
        box-shadow: 0 var(--line) var(--border);

        /* Forced colours drop shadows. */
        @media (forced-colors: active) {
            margin-block-end: calc(-1 * var(--line));
            border-block-end: var(--line) solid;
        }
    }

    /* Puts the arrow's stroke, a sixth of its 20px box in, on the posts' edge. */
    .thread-header :global(.thread-header__back) {
        margin-inline-start: calc(var(--post-inset) - (var(--size-control) - 20px) / 2 - 20px / 6);
        /* It sits in the page's scroll padding, so focus would scroll the page to clear it. */
        scroll-margin-block-start: calc(-1 * (var(--size-thread-header) + var(--ring-room)));

        /* The ring fits between the button and the window's top. */
        &:focus-visible {
            outline-offset: var(--line);
        }
    }

    /* The phone's top bar has the same. */
    @media (width < 43.75em) {
        .thread-header {
            display: none;
        }
    }

    /* Keeps a focused element and its ring clear of the header. */
    @media (width >= 43.75em) {
        :global(:root:has(.thread-header)) {
            --ring-room: calc(var(--focus-width) + var(--focus-offset));

            scroll-padding-block-start: calc(var(--size-thread-header) + var(--ring-room));
        }
    }
}
</style>
