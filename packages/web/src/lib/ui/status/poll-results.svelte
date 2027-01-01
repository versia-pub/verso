<script lang="ts">
import Check from "@lucide/svelte/icons/check";
import type { Poll } from "../../api/mod.ts";
import EmojiText from "./emoji-text.svelte";
import "./poll-option.css";
import { pollShares } from "./poll.ts";

type Props = {
    poll: Poll;
    /** Whether the bars grow from nothing, for results the viewer just asked for. */
    grow: boolean;
};

let { poll, grow }: Props = $props();

let list = $state<HTMLUListElement>();

const shares = $derived(pollShares(poll));

/** Focuses the results, for when the control that had focus is gone. */
export const focus = (): void => list?.focus({ preventScroll: true });
</script>

<ul
    bind:this={list}
    class="poll-results"
    class:poll-results--grow={grow}
    aria-label="Poll results"
    tabindex="-1"
>
    {#each shares as share}
        <li
            class="poll-option poll-results__option"
            class:poll-results__option--own={share.own}
            class:poll-results__option--untold={share.votes === undefined}
        >
            {#if share.votes !== undefined}
                <span class="poll-results__fill" style:--share="{share.percent}%"></span>
            {/if}
            <span class="poll-results__title">
                <span class="poll-option__text">
                    <EmojiText text={share.title} emojis={poll.emojis} />
                </span>
                {#if share.own}
                    <Check class="poll-results__check" size={16} aria-hidden="true" />
                    <span class="visually-hidden">Your vote</span>
                {/if}
            </span>
            {#if share.votes !== undefined}
                <span class="poll-results__percent">{share.percent}%</span>
            {/if}
        </li>
    {/each}
</ul>

<style>
@layer components {
    .poll-results {
        display: grid;
        gap: var(--space-1);

        /* Focused only by script, after a vote. */
        &:focus {
            outline: none;
        }
    }

    .poll-results__option {
        /* Forced colors drop the backgrounds, so the border shows the row there. */
        --edge: transparent;

        position: relative;
        flex-wrap: wrap;
        background: var(--soft);
        overflow: hidden;

        &.poll-results__option--own.poll-results__option--untold {
            --edge: var(--accent-line);
        }
    }

    .poll-results__fill {
        position: absolute;
        inset-block: 0;
        inset-inline-start: 0;
        inline-size: var(--share);
        background: var(--press);
        transition: inline-size var(--duration-spring) var(--ease-out);

        /* A bar below the words, as system colours promise no contrast for text on a fill. */
        @media (forced-colors: active) {
            forced-color-adjust: none;
            inset-block-start: auto;
            block-size: var(--space-1);
            background: Highlight;
        }
    }

    .poll-results__option--own .poll-results__fill {
        background: var(--accent-soft);

        @media (forced-colors: active) {
            background: Highlight;
        }
    }

    .poll-results--grow .poll-results__fill {
        @starting-style {
            inline-size: 0;
        }
    }

    /* Positioned, so the text paints over the fill. */
    .poll-results__title {
        position: relative;
        display: flex;
        /* With less room than this, as in large text on a phone, the percentage goes below. */
        flex: 1 1 3rem;
        align-items: center;
        gap: var(--space-2);
        min-inline-size: 0;
    }

    .poll-results__title :global(.poll-results__check) {
        flex: none;
    }

    .poll-results__percent {
        position: relative;
        flex: none;
        margin-inline-start: auto;
    }
}
</style>
