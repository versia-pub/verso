<script lang="ts">
import CalendarClock from "@lucide/svelte/icons/calendar-clock";
import X from "@lucide/svelte/icons/x";
import { formatScheduled, SCHEDULE_LEAD_TEXT, scheduleProblem } from "./schedule.ts";

type Props = {
    /** The ISO time the post is scheduled for. */
    scheduledAt: string;
    /** Whether the chip can be cleared. */
    disabled?: boolean;
    /** Called to schedule nothing. */
    onClear: () => void;
};

let { scheduledAt, disabled = false, onClear }: Props = $props();

// Read when the time changes, not as the clock moves; posting checks again.
const soon = $derived(scheduleProblem(scheduledAt, new Date()) === "soon");
const time = $derived(formatScheduled(scheduledAt, navigator.language));
</script>

<span class="schedule-chip" class:schedule-chip--soon={soon}>
    <CalendarClock class="schedule-chip__icon" size={18} aria-hidden="true" />
    <span
        class="schedule-chip__text"
        title="Scheduled for {time}{soon ? `, but it must be ${SCHEDULE_LEAD_TEXT}` : ''}"
    >
        <span class="visually-hidden">Scheduled for</span>
        {time}{#if soon}<span aria-hidden="true">&nbsp;·</span> too soon{/if}
    </span>
    <button
        type="button"
        class="schedule-chip__clear"
        aria-label="Don't schedule"
        aria-disabled={disabled}
        onclick={() => {
            if (!disabled) onClear();
        }}
    >
        <X size={16} aria-hidden="true" />
    </button>
</span>

<style>
@layer components {
    .schedule-chip {
        display: inline-flex;
        align-items: center;
        flex: none;
        gap: var(--space-2);
        max-width: 100%;
        min-height: var(--size-target);
        padding-inline: var(--space-3) var(--space-1);
        border: 1px solid var(--border);
        border-radius: var(--radius-pill);
        background: var(--soft);
        color: var(--text);
        font-size: var(--text-meta);

        &.schedule-chip--soon {
            border-color: var(--danger);
            color: var(--danger);
        }
    }

    .schedule-chip :global(.schedule-chip__icon) {
        flex: none;
    }

    .schedule-chip__text {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .schedule-chip__clear {
        display: inline-flex;
        flex: none;
        align-items: center;
        justify-content: center;
        width: var(--size-target);
        height: var(--size-target);
        margin-block: -1px;
        padding: 0;
        border: 0;
        border-radius: var(--radius-pill);
        background: transparent;
        color: inherit;
        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:not([aria-disabled="true"]):active {
            scale: var(--scale-press);
        }

        &[aria-disabled="true"] {
            opacity: var(--opacity-disabled);
            cursor: default;
        }
    }

    @media (hover: hover) {
        .schedule-chip__clear:not([aria-disabled="true"]):hover {
            background: var(--accent-soft);
        }
    }
}
</style>
