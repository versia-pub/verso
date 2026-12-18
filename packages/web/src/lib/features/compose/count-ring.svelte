<script lang="ts">
import { untrack } from "svelte";
import { announcementFor, countLabel, levelOf } from "./count-level.ts";

type Props = {
    /** How many characters are left, which is negative past the limit. */
    remaining: number;
    /** The most characters allowed. */
    max: number;
};

let { remaining, max }: Props = $props();

const level = $derived(levelOf(remaining, max));
const over = $derived(level === "over");

// Only a change of level is announced, not every key press or a draft restored near the limit.
let announcement = $state("");
let before = untrack(() => level);
$effect(() => {
    announcement = announcementFor(before, level, untrack(() => remaining));
    before = level;
});
</script>

<span class="count-ring" class:count-ring--over={over}>
    {#if level !== "none"}
        <span aria-hidden="true">{countLabel(remaining)}</span>
    {/if}
    <span class="visually-hidden" role="status">{announcement}</span>
</span>

<style>
@layer components {
    /* Empty under the limit, but it keeps its width so the footer doesn't shift at the threshold. */
    .count-ring {
        display: inline-flex;
        flex: none;
        align-items: center;
        justify-content: end;
        /* Takes the row's free room, which keeps it at the end. */
        margin-inline-start: auto;
        min-inline-size: 1.5rem;
        color: var(--muted);
        font-size: var(--text-sm);
        font-variant-numeric: tabular-nums;
    }

    .count-ring--over {
        color: var(--danger);
    }
}
</style>
