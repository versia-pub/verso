<script lang="ts">
import { tick, untrack } from "svelte";
import type { Poll } from "../../api/mod.ts";
import Button from "../button.svelte";
import { clock } from "../clock.svelte.ts";
import PollChoices from "./poll-choices.svelte";
import PollResults from "./poll-results.svelte";
import { canVote, pollClosing, pollVotes, resultsHidden } from "./poll.ts";

type Props = {
    poll: Poll;
    /** Called when the viewer votes. Without it the poll only shows its results. */
    onvote?: (choices: readonly number[]) => Promise<void>;
};

let { poll, onvote }: Props = $props();

let chosen = $state.raw<number[]>([]);
let peeking = $state(false);
let busy = $state(false);
// Bars grow in only for results the viewer asked for, not those a page loads with.
let asked = $state(false);
let root = $state<HTMLElement>();
let resultsList = $state<PollResults>();

const votable = $derived(onvote !== undefined && canVote(poll, clock.now));
const hidden = $derived(resultsHidden(poll));
const results = $derived(!votable || (peeking && !hidden));
const closing = $derived(pollClosing(poll, clock.now));
// A live update can take options away, or allow only one, while someone is choosing.
const picked = $derived(
    chosen
        .filter((index) => index < poll.options.length)
        .slice(poll.multiple ? 0 : -1)
        .sort((a, b) => a - b),
);

// The form goes after a vote, or when the poll ends or a vote arrives from elsewhere.
$effect.pre(() => {
    if (votable || !untrack(() => root)?.contains(document.activeElement)) return;

    void tick().then(() => resultsList?.focus());
});

const vote = async (event: SubmitEvent): Promise<void> => {
    event.preventDefault();
    if (busy || onvote === undefined || picked.length === 0) return;

    busy = true;
    asked = true;
    await onvote(picked);
    busy = false;
};
</script>

<svelte:element
    this={votable ? "form" : "div"}
    bind:this={root}
    class="status-poll"
    onsubmit={votable ? vote : undefined}
    data-feed-keep={votable && picked.length > 0 ? "" : undefined}
>
    {#if results}
        <PollResults bind:this={resultsList} {poll} grow={asked} />
    {:else}
        <PollChoices {poll} chosen={picked} {busy} onChange={(next) => (chosen = next)} />
    {/if}
    <div class="status-poll__footer">
        <p class="status-poll__meta">
            <span>{pollVotes(poll)}</span>
            {#if closing !== undefined}
                <span>{closing}</span>
            {/if}
            {#if hidden}
                <span>Results show at the end</span>
            {/if}
        </p>
        {#if votable}
            <div class="status-poll__actions">
                {#if !hidden}
                    <Button
                        variant="ghost"
                        onclick={() => {
                            peeking = !peeking;
                            asked = true;
                        }}
                    >
                        {peeking ? "Back to voting" : "See results"}
                    </Button>
                {/if}
                {#if !results}
                    <Button
                        variant="strong"
                        type="submit"
                        disabled={picked.length === 0}
                        aria-disabled={busy || undefined}
                    >
                        Vote
                    </Button>
                {/if}
            </div>
        {/if}
    </div>
</svelte:element>

<style>
@layer components {
    .status-poll__footer {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-2);
        margin-block-start: var(--space-2);
    }

    .status-poll__meta {
        display: flex;
        flex: 1 1 auto;
        flex-wrap: wrap;
        gap: var(--space-1);
        margin: 0;
        color: var(--muted);
        font-size: var(--text-sm);

        /* Each part brings its own dot, so a wrapped line starts with one rather than ending in one. */
        & > * + *::before {
            content: "·" / "";
            margin-inline-end: var(--space-1);
        }
    }

    .status-poll__actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: var(--space-2);
        margin-inline-start: auto;
    }
}
</style>
