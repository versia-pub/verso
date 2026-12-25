<script lang="ts">
import Bookmark from "@lucide/svelte/icons/bookmark";
import Ellipsis from "@lucide/svelte/icons/ellipsis";
import MessageCircle from "@lucide/svelte/icons/message-circle";
import Quote from "@lucide/svelte/icons/quote";
import Repeat from "@lucide/svelte/icons/repeat";
import Heart from "@lucide/svelte/icons/heart";
import SmilePlus from "@lucide/svelte/icons/smile-plus";
import type { Snippet } from "svelte";
import type { Status } from "../../api/mod.ts";
import { Menu } from "../menu/mod.ts";
import { actionLabel, compactCount } from "./labels.ts";
import { nameOf } from "./name.ts";

type Props = {
    status: Status;
    /** Called when the viewer replies to it. The button is off without it. */
    onreply?: () => void;
    /** Called when the viewer favourites or unfavourites it. The button is off without it. */
    onfavourite?: () => void;
    /** Called when the viewer boosts or unboosts it. The button is off without it. */
    onboost?: () => void;
    /** Called when the viewer quotes it. Without it there is no button. */
    onquote?: () => void;
    /** Called when the viewer bookmarks or unbookmarks it. The button is off without it. */
    onbookmark?: () => void;
    /** The content of the React button's popover. Without it there is no button. */
    reactionPicker?: Snippet;
    /** The content of the ⋯ menu. Without it there is no button. */
    menu?: Snippet;
};

let {
    status,
    onreply,
    onfavourite,
    onboost,
    onquote,
    onbookmark,
    reactionPicker,
    menu,
}: Props = $props();

let popup = $state<Menu>();
let reactTrigger = $state<HTMLButtonElement>();

/** The React button, if there is one. */
export const reactButton = (): HTMLElement | undefined => reactTrigger;

/** Opens the ⋯ menu at a point of the viewport. */
export const openAt = (x: number, y: number): void => popup?.openAt(x, y);

const author = $derived(nameOf(status.account));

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

<div class="status-actions">
    <div class="status-actions__main">
        <button
            type="button"
            class="status-actions__action"
            aria-label={actionLabel(`Reply to ${author}`, status.replies_count, "reply", "replies")}
            disabled={onreply === undefined}
            onclick={onreply}
        >
            <MessageCircle size={20} aria-hidden="true" />
            {@render count(status.replies_count)}
        </button>
        <button
            type="button"
            class="status-actions__action status-actions__action--tint"
            aria-label={actionLabel(`Boost post by ${author}`, status.reblogs_count, "boost", "boosts")}
            aria-pressed={status.reblogged ?? false}
            disabled={onboost === undefined}
            onclick={turnsOn(status.reblogged, () => boosted++, onboost)}
        >
            {#key boosted}
                <span class="status-actions__icon" class:status-actions__icon--boost={boosted > 0}>
                    <Repeat size={20} aria-hidden="true" />
                </span>
            {/key}
            {@render count(status.reblogs_count)}
        </button>
        {#if onquote !== undefined}
            <button
                type="button"
                class="status-actions__action"
                aria-label="Quote post by {author}"
                onclick={onquote}
            >
                <Quote size={20} aria-hidden="true" />
            </button>
        {/if}
        <button
            type="button"
            class="status-actions__action status-actions__action--fill"
            aria-label={actionLabel(`Like post by ${author}`, status.favourites_count, "like", "likes")}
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
                        <Heart size={20} aria-hidden="true" />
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
        {#if reactionPicker !== undefined}
            <Menu role="dialog">
                {#snippet children(trigger)}
                    <button
                        bind:this={reactTrigger}
                        type="button"
                        class="status-actions__action"
                        aria-label="React to post by {author}"
                        {...trigger}
                    >
                        <SmilePlus size={20} aria-hidden="true" />
                    </button>
                    {@render reactionPicker()}
                {/snippet}
            </Menu>
        {/if}
    </div>
    <div class="status-actions__end">
        <button
            type="button"
            class="status-actions__action status-actions__action--fill"
            aria-label="Bookmark post by {author}"
            aria-pressed={status.bookmarked ?? false}
            disabled={onbookmark === undefined}
            onclick={turnsOn(status.bookmarked, () => bookmarked++, onbookmark)}
        >
            {#key bookmarked}
                <span
                    class="status-actions__icon"
                    class:status-actions__icon--bookmark={bookmarked > 0}
                >
                    <Bookmark size={20} aria-hidden="true" />
                </span>
            {/key}
        </button>
        {#if menu !== undefined}
            <Menu role="dialog" bind:this={popup}>
                {#snippet children(trigger)}
                    <button
                        type="button"
                        class="status-actions__action"
                        aria-label="More for post by {author}"
                        {...trigger}
                    >
                        <Ellipsis size={20} aria-hidden="true" />
                    </button>
                    {@render menu()}
                {/snippet}
            </Menu>
        {/if}
    </div>
</div>

<style>
@layer components {
    /* Wide counts wrap the end group onto a second line, whose targets keep off the first's. */
    .status-actions {
        container-type: inline-size;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        row-gap: calc(var(--size-target) - var(--size-action));
    }

    .status-actions__main,
    .status-actions__end {
        /* How far each hover box reaches past its button. */
        --status-actions-bleed: var(--space-2);

        /* Tight up to a 320px phone's row, so three 2-digit counts fit; 390px phones keep 16px. */
        @container (width < 18.5rem) {
            --status-actions-bleed: var(--space-1);
        }
    }

    .status-actions__main {
        display: flex;
    }

    /* Saving for later and the menu stand apart from what the post says to others. */
    .status-actions__end {
        display: flex;
        gap: calc(2 * var(--status-actions-bleed));
        margin-inline-start: auto;
    }

    .status-actions__action {
        position: relative;
        isolation: isolate;
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        min-height: var(--size-action);
        color: var(--muted);
        font-size: var(--text-sm);
        font-weight: 600;
        text-decoration: none;
        transition:
            color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        /* The hover box reaches past the button, so the icon lines up with the text above. */
        &::before {
            content: "";
            position: absolute;
            z-index: -1;
            inset-block: 0;
            inset-inline: calc(-1 * var(--status-actions-bleed));
            border-radius: var(--radius-pill);
            transition: background-color var(--duration-fast) var(--ease-out);
        }

        /* A 44px-tall target as wide as the hover box, so neighbouring targets don't overlap. */
        &::after {
            content: "";
            position: absolute;
            inset-block: min(0px, calc((var(--size-target) - 100%) / -2));
            inset-inline: calc(-1 * var(--status-actions-bleed));
        }

        /* Above the next button's hover box, with the ring around that box. */
        &:focus-visible {
            z-index: 1;
            outline: none;
        }

        &:focus-visible::before {
            outline: var(--focus-width) solid var(--focus-ring);
            outline-offset: 2px;
        }

        &:not(:disabled):active {
            scale: var(--scale-press);
        }

        /* Disabled controls are exempt from contrast minimums (WCAG 1.4.3, 1.4.11). */
        &:disabled {
            color: var(--muted);
        }

        &[aria-pressed="true"]:not(:disabled) {
            color: var(--link);

            & :global(svg) {
                stroke-width: 3;
            }
        }

        &.status-actions__action--fill[aria-pressed="true"] :global(svg) {
            fill: currentColor;
        }

        /* An icon with no filled form shows it is on with its hover box instead. */
        &.status-actions__action--tint[aria-pressed="true"]:not(:disabled)::before {
            background: color-mix(in srgb, var(--link) 14%, transparent);
        }
    }

    /* Two bleeds apart, so neighbouring hover boxes meet without overlapping. */
    .status-actions__main > .status-actions__action {
        margin-inline-end: calc(2 * var(--status-actions-bleed));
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
        white-space: nowrap;
    }

    @media (hover: hover) {
        .status-actions__action:hover:not(:disabled) {
            &:not([aria-pressed="true"]) {
                color: var(--text);
            }

            &::before {
                background: var(--hover);
            }
        }
    }

    .status-actions__action:active:not(:disabled)::before {
        background: var(--press);
    }

    .status-actions__action.status-actions__action--tint[aria-pressed="true"]:active:not(:disabled)::before {
        background: color-mix(in srgb, var(--link) 24%, transparent);
    }
}
</style>
