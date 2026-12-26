<script lang="ts">
import CalendarClock from "@lucide/svelte/icons/calendar-clock";
import X from "@lucide/svelte/icons/x";
import Button from "../../ui/button.svelte";
import { formatScheduled, SCHEDULE_LEAD_TEXT, scheduleProblem } from "./schedule.ts";

type Props = {
    /** The ISO time the post is scheduled for. */
    scheduledAt: string;
    /** Called to schedule nothing. */
    onClear: () => void;
};

let { scheduledAt, onClear }: Props = $props();

// Read when the time changes, not as the clock moves; posting checks again.
const soon = $derived(scheduleProblem(scheduledAt, new Date()) === "soon");
const time = $derived(formatScheduled(scheduledAt, navigator.language));
</script>

<span class="schedule-chip" class:schedule-chip--soon={soon}>
    <CalendarClock class="schedule-chip__icon" size={16} aria-hidden="true" />
    <span
        class="truncate"
        title="Scheduled for {time}{soon ? `, but it must be ${SCHEDULE_LEAD_TEXT}` : ''}"
    >
        <span class="visually-hidden">Scheduled for</span>
        {time}{#if soon}<span aria-hidden="true">&nbsp;·</span> too soon{/if}
    </span>
    <Button
        variant="icon"
        pill
        class="schedule-chip__clear"
        aria-label="Don't schedule"
        onclick={onClear}
    >
        <X size={16} aria-hidden="true" />
    </Button>
</span>

<style>
@layer components {
    .schedule-chip {
        --edge: var(--border);

        display: inline-flex;
        align-items: center;
        flex: none;
        gap: var(--space-2);
        max-width: 100%;
        min-height: var(--size-target);
        padding-inline: var(--space-3) var(--space-1);
        border: var(--line) solid var(--edge);
        box-shadow: var(--edge-ring);
        border-radius: var(--radius-pill);
        background: var(--soft);
        color: var(--text);
        font-size: var(--text-sm);

        &.schedule-chip--soon {
            --edge: var(--danger);
            color: var(--danger);
        }
    }

    .schedule-chip :global(.schedule-chip__icon) {
        flex: none;
    }

    /* Outranks the button's colour on hover and press, so the X keeps the chip's. */
    .schedule-chip :global(.button.schedule-chip__clear) {
        margin-block: calc(-1 * var(--line));
        color: inherit;
    }
}
</style>
