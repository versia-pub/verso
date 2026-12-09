<script lang="ts">
import Bookmark from "@lucide/svelte/icons/bookmark";
import MessageCircle from "@lucide/svelte/icons/message-circle";
import Repeat from "@lucide/svelte/icons/repeat";
import Star from "@lucide/svelte/icons/star";
import type { Status } from "../../api/mod.ts";
import { actionLabel, compactCount } from "./labels.ts";

type Props = {
    status: Status;
    /** Shows only Reply and Favourite. */
    compact?: boolean;
    /** Called when the viewer replies to it. The button is off without it. */
    onreply?: () => void;
    /** Called when the viewer favourites or unfavourites it. The button is off without it. */
    onfavourite?: () => void;
    /** Called when the viewer boosts or unboosts it. The button is off without it. */
    onboost?: () => void;
    /** Called when the viewer bookmarks or unbookmarks it. The button is off without it. */
    onbookmark?: () => void;
};

let { status, compact = false, onreply, onfavourite, onboost, onbookmark }: Props = $props();

const author = $derived(status.account.display_name || status.account.username);

// Counts the clicks that turned each action on, so its icon animation replays.
let boosted = $state(0);
let favourited = $state(0);
let bookmarked = $state(0);

const turnsOn =
    (pressed: boolean | null | undefined, bump: () => void, handler?: () => void) => () => {
        if (!pressed) bump();

        handler?.();
    };
</script>

{#snippet count(value: number)}
    {#if value > 0}
        <span class="status-actions__count">{compactCount(value)}</span>
    {/if}
{/snippet}

<div class="status-actions" class:status-actions--compact={compact}>
    <button
        type="button"
        class="status-actions__action"
        aria-label={actionLabel(`Reply to ${author}`, status.replies_count, "reply", "replies")}
        disabled={onreply === undefined}
        onclick={onreply}
    >
        <MessageCircle size={18} aria-hidden="true" />
        {@render count(status.replies_count)}
    </button>
    {#if !compact}
        <button
            type="button"
            class="status-actions__action"
            aria-label={actionLabel("Boost", status.reblogs_count, "boost", "boosts")}
            aria-pressed={status.reblogged ?? false}
            disabled={onboost === undefined}
            onclick={turnsOn(status.reblogged, () => boosted++, onboost)}
        >
            {#key boosted}
                <span class="status-actions__icon" class:status-actions__icon--boost={boosted > 0}>
                    <Repeat size={18} aria-hidden="true" />
                </span>
            {/key}
            {@render count(status.reblogs_count)}
        </button>
    {/if}
    <button
        type="button"
        class="status-actions__action status-actions__action--fill"
        aria-label={actionLabel("Favourite", status.favourites_count, "favourite", "favourites")}
        aria-pressed={status.favourited ?? false}
        disabled={onfavourite === undefined}
        onclick={turnsOn(status.favourited, () => favourited++, onfavourite)}
    >
        {#key favourited}
            <span class="status-actions__icon">
                <span
                    class="status-actions__icon"
                    class:status-actions__icon--favourite={favourited > 0}
                >
                    <Star size={18} aria-hidden="true" />
                </span>
                <!-- Outside the popping span, so the dots don't take its scale. -->
                {#if favourited > 0}
                    <span class="status-actions__burst" aria-hidden="true">
                        {#each [0, 60, 120, 180, 240, 300] as angle (angle)}
                            <i style:--status-actions-angle="{angle}deg"></i>
                        {/each}
                    </span>
                {/if}
            </span>
        {/key}
        {@render count(status.favourites_count)}
    </button>
    {#if !compact}
        <button
            type="button"
            class="status-actions__action status-actions__action--fill"
            aria-label="Bookmark"
            aria-pressed={status.bookmarked ?? false}
            disabled={onbookmark === undefined}
            onclick={turnsOn(status.bookmarked, () => bookmarked++, onbookmark)}
        >
            {#key bookmarked}
                <span
                    class="status-actions__icon"
                    class:status-actions__icon--bookmark={bookmarked > 0}
                >
                    <Bookmark size={18} aria-hidden="true" />
                </span>
            {/key}
        </button>
    {/if}
</div>

<style>
@layer components {
    .status-actions {
        display: grid;
        --status-actions-width: 3.5rem;

        /* Equal boxes with room for a two-digit count, so posts line up with each other. */
        grid-auto-columns: var(--status-actions-width);
        grid-auto-flow: column;
        gap: 0.125rem;
        /* Lines the first (18px, countless) icon up with the text above it. */
        margin-inline-start: calc((18px - var(--status-actions-width)) / 2);

        /* Icons start at the same place whatever their count, with room for "1.2k". */
        &.status-actions--compact {
            --status-actions-width: 4.25rem;
            --status-actions-lead: 19px;

            margin-inline-start: calc(-1 * var(--status-actions-lead));
        }
    }

    .status-actions__action {
        position: relative;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: var(--space-1);
        min-height: 2rem;
        padding: 0 var(--space-2);
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--muted);
        font-size: var(--text-sm);
        font-weight: 600;
        text-decoration: none;
        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        /* The 44px target, around a smaller hover box that keeps clear of the text above. */
        &::after {
            content: "";
            position: absolute;
            inset: calc((var(--size-target) - 100%) / -2) 0;
        }

        .status-actions--compact & {
            justify-content: start;
            padding-inline: var(--status-actions-lead) 0;
        }

        /* Above the next button's hover fill. */
        &:focus-visible {
            z-index: 1;
        }

        &:not(:disabled):active {
            scale: var(--scale-press);
        }

        /* Disabled controls are exempt from contrast minimums (WCAG 1.4.3, 1.4.11). */
        &:disabled {
            color: var(--muted);
            cursor: default;
            opacity: 0.5;
        }

        &[aria-pressed="true"] {
            color: var(--link);

            & :global(svg) {
                stroke-width: 3;
            }
        }

        &.status-actions__action--fill[aria-pressed="true"] :global(svg) {
            fill: currentColor;
        }
    }

    .status-actions__icon {
        position: relative;
        display: inline-flex;

        &.status-actions__icon--favourite {
            animation: status-actions-pop var(--duration-spring) both;
        }

        &.status-actions__icon--boost {
            /* Ends back at 0deg, which the half-turn-symmetric icon hides. */
            animation: status-actions-turn var(--duration-spring) var(--ease-spring) backwards;
        }

        &.status-actions__icon--bookmark {
            animation: status-actions-drop var(--duration-spring) var(--ease-spring) both;
        }
    }

    .status-actions__burst {
        position: absolute;
        inset: 0;
        pointer-events: none;

        & i {
            position: absolute;
            inset: calc(50% - 2px);
            border-radius: 50%;
            background: var(--accent);
            opacity: 0;
            rotate: var(--status-actions-angle);
            animation: status-actions-burst var(--duration-burst) var(--ease-out) both;
        }
    }

    @keyframes status-actions-pop {
        0% {
            scale: 1;
            animation-timing-function: var(--ease-out);
        }

        35% {
            scale: 1.25;
            animation-timing-function: var(--ease-spring);
        }

        100% {
            scale: 1;
        }
    }

    @keyframes status-actions-turn {
        from {
            rotate: 0deg;
        }

        to {
            rotate: 180deg;
        }
    }

    @keyframes status-actions-drop {
        from {
            translate: 0 -0.25rem;
        }

        to {
            translate: 0 0;
        }
    }

    @keyframes status-actions-burst {
        from {
            opacity: 1;
            transform: translateY(0) scale(1);
        }

        to {
            opacity: 0;
            transform: translateY(-0.875rem) scale(0);
        }
    }

    .status-actions__count {
        font-variant-numeric: tabular-nums;
    }

    @media (hover: hover) {
        .status-actions__action:hover:not(:disabled) {
            background: var(--soft);
            color: var(--text);
        }
    }
}
</style>
