<!--
@component
Keeps the place of a post of a thread that can't be shown.
-->
<script lang="ts">
import MessageCircleX from "@lucide/svelte/icons/message-circle-x";
</script>

<li class="gone-row">
    <MessageCircleX size={20} aria-hidden="true" />
    <p class="gone-row__text">A post here isn’t available any more.</p>
</li>

<style>
@layer components {
    .gone-row {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        min-height: var(--size-touch);
        padding-inline: var(--post-inset);
        color: var(--muted);

        & > :global(svg) {
            flex: none;
        }
    }

    /* The thread's line takes the divider's place. */
    :global(.rows) > .gone-row {
        border-top: 0;
    }

    .gone-row__text {
        min-width: 0;
        margin: 0;
    }
}
</style>
