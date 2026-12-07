<script lang="ts">
import { untrack } from "svelte";
import { announcementFor, fillOf, levelOf } from "./count-level.ts";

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
const near = $derived(level !== "none");

// Only a change of level is announced, not every key press or a draft restored near the limit.
let announcement = $state("");
let before = untrack(() => level);
$effect(() => {
    announcement = announcementFor(before, level, untrack(() => remaining));
    before = level;
});
</script>

<span class="count-ring" class:count-ring--over={over} style:--fill={fill}>
    {#if near}
        <span class="count-ring__number" aria-hidden="true">{remaining}</span>
    {/if}
    <span class="count-ring__ring" aria-hidden="true"></span>
    <span class="visually-hidden" role="status">{announcement}</span>
</span>

<style>
@layer components {
    .count-ring {
        --ring-color: var(--accent);
        --ring-size: 1.5rem;
        --ring-width: 3px;

        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
        color: var(--muted);
        font-size: var(--text-sm);
        font-variant-numeric: tabular-nums;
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
            var(--soft) 0
        );
        mask: radial-gradient(
            farthest-side,
            transparent calc(100% - var(--ring-width)),
            #000 calc(100% - var(--ring-width) + 0.5px)
        );
    }
}
</style>
