<script lang="ts">
import Clock from "@lucide/svelte/icons/clock";
import Flag from "@lucide/svelte/icons/flag";
import Hand from "@lucide/svelte/icons/hand";
import Heart from "@lucide/svelte/icons/heart";
import Lightbulb from "@lucide/svelte/icons/lightbulb";
import PawPrint from "@lucide/svelte/icons/paw-print";
import Plane from "@lucide/svelte/icons/plane";
import Smile from "@lucide/svelte/icons/smile";
import Utensils from "@lucide/svelte/icons/utensils";
import Volleyball from "@lucide/svelte/icons/volleyball";
import type { Component } from "svelte";
import type { Attachment } from "svelte/attachments";
import type { EmojiSection } from "./emoji-catalog.ts";
import { recentId } from "./picker-view.ts";

type Props = {
    sections: readonly EmojiSection[];
    /** The id of the section in view. */
    current: string | undefined;
    /** Called with the id of the section to scroll to. */
    onJump: (id: string) => void;
};

let { sections, current, onJump }: Props = $props();

type Icon = Component<{ size?: number; "aria-hidden"?: "true" }>;

const icons: Record<string, Icon> = {
    [recentId]: Clock,
    "smileys-emotion": Smile,
    "people-body": Hand,
    "animals-nature": PawPrint,
    "food-drink": Utensils,
    "travel-places": Plane,
    activities: Volleyball,
    objects: Lightbulb,
    symbols: Heart,
    flags: Flag,
};

let bar = $state<HTMLElement>();

$effect(() => {
    if (current === undefined) return;

    bar?.querySelector('[aria-current="true"]')?.scrollIntoView({
        inline: "nearest",
        block: "nearest",
    });
});

// A wheel turns the bar sideways, as the bar has no scrollbar to drag.
const wheel: Attachment<HTMLElement> = (node) => {
    const onwheel = (event: WheelEvent): void => {
        if (
            node.scrollWidth <= node.clientWidth || Math.abs(event.deltaX) > Math.abs(event.deltaY)
        ) {
            return;
        }

        event.preventDefault();
        node.scrollLeft += event.deltaY;
    };
    node.addEventListener("wheel", onwheel, { passive: false });

    return () => node.removeEventListener("wheel", onwheel);
};
</script>

<div bind:this={bar} class="emoji-jump-bar" role="group" aria-label="Emoji categories"
    {@attach wheel}>
    {#each sections as { id, label, emoji } (id)}
        {@const Icon = icons[id]}
        <button
            type="button"
            class="emoji-jump-bar__button"
            title={label}
            aria-label={label}
            aria-current={current === id ? "true" : undefined}
            onclick={() => onJump(id)}
        >
            {#if Icon !== undefined}
                <Icon size={20} aria-hidden="true" />
            {:else if emoji[0]?.url !== undefined}
                <img
                    class="emoji-jump-bar__image"
                    src={emoji[0].url}
                    alt=""
                    loading="lazy"
                    decoding="async"
                />
            {:else}
                <Smile size={20} aria-hidden="true" />
            {/if}
        </button>
    {/each}
</div>

<style>
@layer components {
    .emoji-jump-bar {
        display: flex;
        flex: none;
        gap: var(--space-1);
        /* Holds its height while the sections load. */
        min-block-size: 2.5rem;
        padding: 0 var(--emoji-box-inset) var(--space-2);
        /* Keeps the padding at either end when it scrolls to a button. */
        scroll-padding-inline: var(--emoji-box-inset);
        overflow-x: auto;
        overscroll-behavior: contain;
        scrollbar-width: none;
    }

    .emoji-jump-bar__button {
        display: grid;
        flex: 1 0 2rem;
        place-items: center;
        block-size: var(--size-control-sm);
        border: var(--line) solid transparent;
        border-radius: var(--radius-md);
        color: var(--muted);
        transition:
            background-color var(--duration-fast) var(--ease-out),
            color var(--duration-fast) var(--ease-out);

        &[aria-current="true"] {
            background: var(--accent-soft);
            color: var(--text);

            /* Forced colors drop the background, so the border shows the section there. */
            @media (forced-colors: active) {
                border-color: Highlight;
            }
        }

        /* Inset, since the bar clips what reaches past its buttons. */
        &:focus-visible {
            outline-offset: calc(-1 * var(--focus-width));
        }
    }

    @media (hover: hover) {
        .emoji-jump-bar__button:not([aria-current="true"]):hover {
            background: var(--hover);
            color: var(--text);
        }
    }

    .emoji-jump-bar__button:not([aria-current="true"]):active {
        background: var(--press);
        color: var(--text);
    }

    .emoji-jump-bar__button[aria-current="true"]:active {
        background: var(--accent-strong);
    }

    .emoji-jump-bar__image {
        inline-size: var(--size-icon);
        block-size: var(--size-icon);
        object-fit: contain;
    }
}
</style>
