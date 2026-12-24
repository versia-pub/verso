<script lang="ts">
import type { Poll } from "../../api/mod.ts";
import EmojiText from "../../ui/status/emoji-text.svelte";

type Props = {
    /** The poll of the published post, which an edit leaves as it is. */
    poll: Poll;
};

let { poll }: Props = $props();
</script>

<div class="fixed-poll">
    <ul
        class="fixed-poll__options"
        role="list"
        aria-label={poll.multiple ? "Poll, multiple choices" : "Poll, one choice"}
    >
        {#each poll.options as option}
            <li class="fixed-poll__option">
                <span
                    class="fixed-poll__marker"
                    class:fixed-poll__marker--multiple={poll.multiple}
                    aria-hidden="true"
                ></span>
                <span><EmojiText text={option.title} emojis={poll.emojis} /></span>
            </li>
        {/each}
    </ul>
    <p class="fixed-poll__note">A poll can't be changed after posting.</p>
</div>

<style>
@layer components {
    .fixed-poll {
        display: grid;
        gap: var(--space-2);
        margin-block: var(--space-2);
    }

    .fixed-poll__options {
        display: grid;
        gap: var(--space-2);
        margin: 0;
        padding: 0;
        list-style: none;
    }

    .fixed-poll__option {
        display: flex;
        align-items: flex-start;
        gap: var(--space-2);
        overflow-wrap: anywhere;
    }

    .fixed-poll__marker {
        --fixed-poll-marker: 16px;
        box-sizing: border-box;
        flex: none;
        inline-size: var(--fixed-poll-marker);
        block-size: var(--fixed-poll-marker);
        /* Centred on the option's first line. */
        margin-block-start: calc((1lh - var(--fixed-poll-marker)) / 2);
        border: 2px solid var(--muted);
        border-radius: 50%;

        &.fixed-poll__marker--multiple {
            border-radius: calc(var(--radius-xs) / 2);
        }
    }

    .fixed-poll__note {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-meta);
    }
}
</style>
