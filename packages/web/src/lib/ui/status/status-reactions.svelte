<script lang="ts">
import { SvelteSet } from "svelte/reactivity";
import type { StatusReaction } from "../../api/mod.ts";
import { keepFocus } from "../keep-focus.ts";
import { springUp } from "../motion.ts";
import { compactCount, reactionLabel } from "./labels.ts";

type Props = {
    reactions: readonly StatusReaction[];
    /** Called when the viewer adds or removes a reaction. Without it none can be pressed. */
    onreact?: (reaction: StatusReaction) => void;
    /** Where focus goes when the pill that has it goes. */
    focusFallback?: () => HTMLElement | undefined;
};

let { reactions, onreact, focusFallback = () => undefined }: Props = $props();

/** The addresses of emoji pictures that didn't load. */
const failed = new SvelteSet<string>();
</script>

{#snippet face(reaction: StatusReaction)}
    {#if reaction.url === undefined}
        <span aria-hidden="true">{reaction.name}</span>
    {:else}
        {@const src = reaction.static_url ?? reaction.url}
        {#if failed.has(src)}
            <span class="status-reactions__name" aria-hidden="true">
                :{reaction.name.split("@")[0]}:
            </span>
        {:else}
            <img
    class="status-reactions__emoji"
    {src}
    alt=""
    loading="lazy"
    onerror={() => failed.add(src)}
/>
        {/if}
    {/if}
    <span aria-hidden="true">{compactCount(reaction.count)}</span>
{/snippet}

<!-- Always there, so the first pill of a post on screen is added to it and springs in. -->
<div
    class="status-reactions"
    class:status-reactions--empty={reactions.length === 0}
    role="group"
    aria-label="Reactions"
>
    {#each reactions as reaction (reaction.name)}
        <!-- A local intro doesn't play inside an `{#if}` made along with its row. -->
        <span class="status-reactions__item" in:springUp>
            <!-- Another instance's emoji can't be used here. -->
            {#if onreact !== undefined && !reaction.remote}
                <button
                    type="button"
                    class="status-reactions__reaction status-reactions__reaction--button"
                    class:status-reactions__reaction--me={reaction.me}
                    aria-label={reactionLabel(reaction)}
                    aria-pressed={reaction.me ?? false}
                    onclick={() => onreact(reaction)}
                    {@attach keepFocus(focusFallback)}
                >
                    {@render face(reaction)}
                </button>
            {:else}
                <span
                    class="status-reactions__reaction"
                    class:status-reactions__reaction--me={reaction.me}
                    role="img"
                    aria-label={reactionLabel(reaction)}
                >
                    {@render face(reaction)}
                </span>
            {/if}
        </span>
    {/each}
</div>

<style>
@layer components {
    .status-reactions {
        display: flex;
        flex-wrap: wrap;
        gap: 0.375rem;
        margin-block-start: 0.375rem;

        &.status-reactions--empty {
            display: none;
        }
    }

    .status-reactions__item {
        display: flex;
        min-width: 0;
    }

    /* A pill that can't be pressed has no border, and pads by its width to stay the same size. */
    .status-reactions__reaction {
        display: inline-flex;
        align-items: center;
        gap: 0.375rem;
        min-width: 0;
        min-height: 2rem;
        padding: 0 calc(0.625rem + 1px);
        border-radius: var(--radius-pill);
        background: var(--soft);
        color: var(--text);
        font-size: var(--text-sm);
        font-weight: 600;

        &.status-reactions__reaction--me {
            background: color-mix(in srgb, var(--accent) 26%, var(--surface));
        }
    }

    .status-reactions__reaction--button {
        position: relative;
        padding-inline: 0.625rem;
        border: 1px solid var(--border);
        background: var(--surface);
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        /* Half the gap each way, so the targets of two lines don't overlap. */
        &::after {
            content: "";
            position: absolute;
            inset: -0.1875rem 0;
        }

        /* The thicker border tells yours apart without its color. */
        &.status-reactions__reaction--me {
            padding-inline: calc(0.625rem - 1px);
            border: 2px solid color-mix(in srgb, var(--accent) 70%, var(--text));

            @media (forced-colors: active) {
                border-color: Highlight;
            }
        }

        @media (hover: hover) {
            &:hover {
                background: var(--hover);
            }

            &.status-reactions__reaction--me:hover {
                background: color-mix(in srgb, var(--accent) 36%, var(--surface));
            }
        }

        &:active {
            background: var(--press);
            scale: var(--scale-press);
        }

        &.status-reactions__reaction--me:active {
            background: color-mix(in srgb, var(--accent) 44%, var(--surface));
        }
    }

    .status-reactions__emoji {
        width: 1.125rem;
        height: 1.125rem;
        object-fit: contain;
    }

    .status-reactions__name {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
}
</style>
