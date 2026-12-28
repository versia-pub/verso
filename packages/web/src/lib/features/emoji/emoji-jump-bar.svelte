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
import ScrollFade from "../../ui/scroll-fade.svelte";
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

const reveal = (button: HTMLElement): void =>
    button.scrollIntoView({ inline: "nearest", block: "nearest" });

// Chromium leaves a focused button under the fade. A press would move it from under the pointer.
const revealFocused = ({ currentTarget }: FocusEvent & { currentTarget: HTMLElement }): void => {
    if (currentTarget.matches(":focus-visible")) reveal(currentTarget);
};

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

<ScrollFade
    sideways
    class="emoji-jump-bar"
    role="group"
    aria-label="Emoji categories"
    {@attach wheel}
>
    {#each sections as { id, label, emoji } (id)}
        {@const Icon = icons[id]}
        <button
            type="button"
            class="emoji-jump-bar__button"
            title={label}
            aria-label={label}
            aria-current={current === id ? "true" : undefined}
            onclick={() => onJump(id)}
            onfocus={revealFocused}
            {@attach current === id ? reveal : undefined}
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
</ScrollFade>

<style>
@layer components {
    :global(.emoji-jump-bar) {
        --emoji-jump-size: var(--size-control-sm);

        display: flex;
        flex: none;
        gap: var(--space-1);
        /* Holds its height while the sections load. */
        min-block-size: calc(var(--emoji-jump-size) + var(--space-2));
        padding: 0 var(--emoji-box-inset) var(--space-2);
        /* Keeps the padding when it scrolls back to a button. */
        scroll-padding-inline-start: var(--emoji-box-inset);
        scrollbar-width: none;

        @media (pointer: coarse) {
            --emoji-jump-size: var(--size-touch);

            gap: 0;
        }
    }

    .emoji-jump-bar__button {
        display: grid;
        flex: 1 0 var(--emoji-jump-size);
        place-items: center;
        block-size: var(--emoji-jump-size);
        border: var(--line) solid transparent;
        border-radius: var(--radius-md);
        color: var(--muted);
        transition:
            background-color var(--duration-fast) var(--ease-out),
            color var(--duration-fast) var(--ease-out);

        &[aria-current="true"] {
            background: var(--soft);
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
        /* `:where` lets the pressed fill win over this one. */
        .emoji-jump-bar__button:where(:not([aria-current="true"])):hover {
            background: var(--hover);
            color: var(--text);
        }
    }

    .emoji-jump-bar__button:active {
        background: var(--press);
        color: var(--text);
    }

    .emoji-jump-bar__image {
        inline-size: var(--size-icon);
        block-size: var(--size-icon);
        object-fit: contain;
    }
}
</style>
