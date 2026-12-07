<script lang="ts">
import Bookmark from "@lucide/svelte/icons/bookmark";
import MessageCircle from "@lucide/svelte/icons/message-circle";
import Repeat from "@lucide/svelte/icons/repeat";
import Star from "@lucide/svelte/icons/star";
import type { Status } from "../../api/mod.ts";
import { actionLabel, compactCount } from "./labels.ts";

type Props = {
    status: Status;
    /** Called when the viewer favourites or unfavourites it. The button is off without it. */
    onfavourite?: () => void;
    /** Called when the viewer boosts or unboosts it. The button is off without it. */
    onboost?: () => void;
    /** Called when the viewer bookmarks or unbookmarks it. The button is off without it. */
    onbookmark?: () => void;
};

let { status, onfavourite, onboost, onbookmark }: Props = $props();

const author = $derived(status.account.display_name || status.account.username);
</script>

{#snippet count(value: number)}
    {#if value > 0}
        <span class="status-actions__count">{compactCount(value)}</span>
    {/if}
{/snippet}

<div class="status-actions">
    <a
        class="status-actions__action"
        href="/compose"
        aria-label={actionLabel(`Reply to ${author}`, status.replies_count, "reply", "replies")}
    >
        <MessageCircle size={18} aria-hidden="true" />
        {@render count(status.replies_count)}
    </a>
    <button
        type="button"
        class="status-actions__action"
        aria-label={actionLabel("Boost", status.reblogs_count, "boost", "boosts")}
        aria-pressed={status.reblogged ?? false}
        disabled={onboost === undefined}
        onclick={onboost}
    >
        <Repeat size={18} aria-hidden="true" />
        {@render count(status.reblogs_count)}
    </button>
    <button
        type="button"
        class="status-actions__action status-actions__action--fill"
        aria-label={actionLabel("Favourite", status.favourites_count, "favourite", "favourites")}
        aria-pressed={status.favourited ?? false}
        disabled={onfavourite === undefined}
        onclick={onfavourite}
    >
        <Star size={18} aria-hidden="true" />
        {@render count(status.favourites_count)}
    </button>
    <button
        type="button"
        class="status-actions__action status-actions__action--fill"
        aria-label="Bookmark"
        aria-pressed={status.bookmarked ?? false}
        disabled={onbookmark === undefined}
        onclick={onbookmark}
    >
        <Bookmark size={18} aria-hidden="true" />
    </button>
</div>

<style>
@layer components {
    .status-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.125rem;
        /* Lines the first icon up with the text above it, inside the 44px target. */
        margin: 0.375rem 0 0 calc(-1 * var(--space-3));
    }

    .status-actions__action {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: var(--space-2);
        min-width: var(--size-target);
        min-height: var(--size-target);
        padding: 0 var(--space-3);
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--muted);
        font-size: var(--text-sm);
        font-weight: 600;
        text-decoration: none;
        cursor: pointer;
        transition: background-color var(--duration-fast) var(--ease-out);

        &:disabled {
            cursor: default;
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
