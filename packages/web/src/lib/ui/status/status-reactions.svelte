<script lang="ts">
import type { StatusReaction } from "../../api/mod.ts";
import { reactionLabel } from "./labels.ts";

type Props = {
    reactions: readonly StatusReaction[];
    /** Called when the viewer adds or removes a reaction. The buttons are off without it. */
    onreact?: (reaction: StatusReaction) => void;
};

let { reactions, onreact }: Props = $props();
</script>

{#if reactions.length > 0}
    <div class="status-reactions">
        {#each reactions as reaction (reaction.name)}
            <button
                type="button"
                class="status-reactions__reaction"
                class:status-reactions__reaction--me={reaction.me}
                aria-label={reactionLabel(reaction)}
                aria-pressed={reaction.me ?? false}
                disabled={onreact === undefined}
                onclick={() => onreact?.(reaction)}
            >
                {#if reaction.url !== undefined}
                    <img
                        class="status-reactions__emoji"
                        src={reaction.static_url ?? reaction.url}
                        alt=""
                        loading="lazy"
                    />
                {:else}
                    <span aria-hidden="true">{reaction.name}</span>
                {/if}
                <span class="status-reactions__count" aria-hidden="true">{reaction.count}</span>
            </button>
        {/each}
    </div>
{/if}

<style>
@layer components {
    .status-reactions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.375rem;
        margin-block-start: 0.375rem;
    }

    .status-reactions__reaction {
        display: inline-flex;
        align-items: center;
        gap: 0.375rem;
        min-height: 2rem;
        padding: 0 0.625rem;
        border: 1px solid var(--border);
        border-radius: var(--radius-pill);
        background: var(--surface);
        color: var(--text);
        font-size: var(--text-sm);
        font-weight: 600;
        cursor: pointer;

        &:disabled {
            cursor: default;
        }

        &.status-reactions__reaction--me {
            border-color: color-mix(in srgb, var(--accent) 70%, var(--surface));
            background: color-mix(in srgb, var(--accent) 26%, var(--surface));
        }
    }

    .status-reactions__emoji {
        width: 1.125rem;
        height: 1.125rem;
        object-fit: contain;
    }

    .status-reactions__count {
        font-variant-numeric: tabular-nums;
    }
}
</style>
