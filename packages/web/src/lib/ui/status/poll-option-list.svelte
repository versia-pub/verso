<script lang="ts">
import type { CustomEmoji } from "../../api/mod.ts";
import EmojiText from "./emoji-text.svelte";
import { limitOptions } from "./poll.ts";

type Props = {
    options: readonly { readonly title: string }[];
    emojis: readonly CustomEmoji[];
    /** Whether several could be picked, which makes the markers square. */
    multiple: boolean;
    /** At most this many options show, then how many more there are. */
    limit?: number;
};

let { options, emojis, multiple, limit }: Props = $props();

const split = $derived(limitOptions(options, limit));
</script>

<ul
    class="poll-option-list"
    role="list"
    aria-label={multiple ? "Poll, multiple choices" : "Poll, one choice"}
>
    {#each split.shown as option}
        <li class="poll-option-list__option">
            <span
                class="poll-option-list__marker"
                class:poll-option-list__marker--multiple={multiple}
                aria-hidden="true"
            ></span>
            <span><EmojiText text={option.title} {emojis} /></span>
        </li>
    {/each}
</ul>
{#if split.more > 0}
    <p class="poll-option-list__more">{split.more} more</p>
{/if}

<style>
@layer components {
    .poll-option-list {
        display: grid;
        gap: var(--space-2);
        margin: 0;
        padding: 0;
        list-style: none;
    }

    .poll-option-list__option {
        display: flex;
        align-items: flex-start;
        gap: var(--space-2);
        overflow-wrap: anywhere;
    }

    .poll-option-list__more {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-sm);
    }

    .poll-option-list__marker {
        --poll-option-list-marker: 16px;
        box-sizing: border-box;
        flex: none;
        inline-size: var(--poll-option-list-marker);
        block-size: var(--poll-option-list-marker);
        /* Centred on the option's first line. */
        margin-block-start: calc((1lh - var(--poll-option-list-marker)) / 2);
        border: 2px solid var(--muted);
        border-radius: 50%;

        &.poll-option-list__marker--multiple {
            border-radius: calc(var(--radius-xs) / 2);
        }
    }
}
</style>
