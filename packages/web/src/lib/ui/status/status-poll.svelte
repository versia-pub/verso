<script lang="ts">
import { clock } from "../clock.svelte.ts";
import Check from "@lucide/svelte/icons/check";
import type { Poll } from "../../api/mod.ts";
import EmojiText from "./emoji-text.svelte";
import { pollClosing, pollShares, pollVotes } from "./poll.ts";

type Props = {
    poll: Poll;
};

let { poll }: Props = $props();

const shares = $derived(pollShares(poll));
const closing = $derived(pollClosing(poll, clock.now));
</script>

<div class="status-poll">
    <ul class="status-poll__options">
        {#each shares as share}
            <li class="status-poll__option" style:--share="{share.percent}%">
                <span class="status-poll__title">
                    <EmojiText text={share.title} emojis={poll.emojis} />
                    {#if share.own}
                        <Check size={16} aria-hidden="true" />
                        <span class="visually-hidden">Your vote</span>
                    {/if}
                </span>
                {#if share.votes !== undefined}
                    <span class="status-poll__percent">{share.percent}%</span>
                {/if}
            </li>
        {/each}
    </ul>
    <p class="status-poll__meta">
        <span>{pollVotes(poll)}</span>
        {#if closing !== undefined}
            <span>{closing}</span>
        {/if}
    </p>
</div>

<style>
@layer components {
    .status-poll__options {
        display: grid;
        gap: 0.375rem;
    }

    .status-poll__option {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: var(--space-3);
        padding: var(--space-2) var(--space-3);
        border-radius: var(--radius-sm);
        background: linear-gradient(
            to right,
            var(--soft) var(--share),
            transparent var(--share)
        );
    }

    .status-poll__title {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-1);
        overflow-wrap: anywhere;
    }

    .status-poll__percent {
        flex: none;
        font-weight: 600;
    }

    .status-poll__meta {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-1);
        margin: var(--space-2) 0 0;
        color: var(--muted);
        font-size: var(--text-sm);

        /* Each part brings its own dot, so a wrapped line starts with one rather than ending in one. */
        & > * + *::before {
            content: "·" / "";
            margin-inline-end: var(--space-1);
        }
    }
}
</style>
