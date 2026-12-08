<script lang="ts">
import { untrack } from "svelte";
import { announcementFor, countLabel, fillOf, levelOf, slotOf } from "./count-level.ts";

type Props = {
    /** How many characters are left, which is negative past the limit. */
    remaining: number;
    /** The most characters allowed. */
    max: number;
};

let { remaining, max }: Props = $props();

const fill = $derived(fillOf(remaining, max));
const level = $derived(levelOf(remaining, max));
const over = $derived(level === "over");
const number = $derived(slotOf(remaining, max) === "number");

// Only a change of level is announced, not every key press or a draft restored near the limit.
let announcement = $state("");
let before = untrack(() => level);
$effect(() => {
    announcement = announcementFor(before, level, untrack(() => remaining));
    before = level;
});
</script>

<span class="count-ring" class:count-ring--over={over}
    class:count-ring--empty={fill === 0}
    style:--fill={fill}>
    {#if number}
        <span class="count-ring__number" aria-hidden="true">{countLabel(remaining)}</span>
    {:else}
        <span class="count-ring__ring" aria-hidden="true"></span>
    {/if}
    <span class="visually-hidden" role="status">{announcement}</span>
</span>

<style>
@layer components {
    .count-ring {
        --ring-color: var(--muted);
        --ring-size: 1.5rem;
        --ring-width: 3px;

        display: inline-flex;
        flex: none;
        align-items: center;
        justify-content: end;
        /* Takes the row's free room, which keeps it at the end. */
        margin-inline-start: auto;
        min-inline-size: var(--ring-size);
        color: var(--muted);
        font-size: var(--text-sm);
        font-variant-numeric: tabular-nums;
        transition: opacity var(--duration-fast) var(--ease-out);

        @media (prefers-reduced-motion: reduce) {
            transition: none;
        }
    }

    /* An empty post keeps the slot, so nothing shifts when the first character comes. */
    .count-ring--empty {
        opacity: 0;
    }

    .count-ring--over {
        --ring-color: var(--danger);
        color: var(--danger);
    }

    .count-ring__ring {
        width: var(--ring-size);
        height: var(--ring-size);
        border-radius: 50%;
        background: conic-gradient(
            var(--ring-color) calc(var(--fill) * 1turn),
            color-mix(in srgb, var(--muted) 30%, var(--surface)) 0
        );
        mask: radial-gradient(
            farthest-side,
            transparent calc(100% - var(--ring-width)),
            #000 calc(100% - var(--ring-width) + 0.5px)
        );
    }
}
</style>
