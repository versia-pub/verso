<script lang="ts">
import ChevronDown from "@lucide/svelte/icons/chevron-down";

const tips = [
    "Say what matters for your post, not every detail.",
    "Start with the most important thing.",
    "Copy any text in the image word for word.",
    `Skip "image of" or "picture of". Screen readers already say it's an image.`,
    "Mention colour, mood or expressions when they're the point.",
    "A sentence or two is usually enough. Charts and screenshots can take longer.",
];

let folded = $state(false);
</script>

{#snippet list()}
    <ul class="alt-tips__list">
        {#each tips as tip}
            <li>{tip}</li>
        {/each}
    </ul>
{/snippet}

<section class="alt-tips alt-tips--open">
    <h3 class="alt-tips__heading">Tips</h3>
    {@render list()}
</section>

<details class="alt-tips alt-tips--fold" bind:open={folded}>
    <summary class="alt-tips__summary" class:alt-tips__summary--open={folded}>
        How to write a good description
        <ChevronDown size={16} aria-hidden="true" />
    </summary>
    {@render list()}
</details>

<style>
@layer components {
    .alt-tips {
        color: var(--muted);
        font-size: var(--text-sm);
    }

    .alt-tips__heading {
        margin: 0 0 var(--space-2);
        color: var(--text);
        font-size: var(--text-sm);
        font-weight: 700;
    }

    .alt-tips__list {
        display: grid;
        gap: var(--space-2);
        padding-inline-start: var(--space-4);
        list-style: disc;
    }

    .alt-tips__summary {
        display: flex;
        align-items: center;
        justify-content: space-between;
        min-height: var(--size-target);
        color: var(--text);
        font-weight: 600;
        list-style: none;
        cursor: pointer;

        &::-webkit-details-marker {
            display: none;
        }

        &.alt-tips__summary--open {
            margin-block-end: var(--space-1);

            & :global(svg) {
                rotate: 180deg;
            }
        }
    }

    /* Open on a screen with room, and folded away on a phone. */
    .alt-tips--fold {
        @media (width >= 43.75em) {
            display: none;
        }
    }

    .alt-tips--open {
        @media (width < 43.75em) {
            display: none;
        }
    }
}
</style>
