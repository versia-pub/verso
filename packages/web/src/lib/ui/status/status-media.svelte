<script lang="ts">
import Eye from "@lucide/svelte/icons/eye";
import EyeOff from "@lucide/svelte/icons/eye-off";
import type { MediaAttachment } from "../../api/mod.ts";
import { prefersReducedMotion } from "svelte/motion";
import { pushState } from "$app/navigation";
import { page } from "$app/state";
import Button from "../button.svelte";
import { hasPicture, mediaLayout, moreStart, viewerIndex, viewerItems } from "./media.ts";
import { revealedMedia } from "./opened.ts";

type Props = {
    /** The status's id, which keeps the media shown while the viewer scrolls away and back. */
    id: string;
    items: readonly MediaAttachment[];
    /** Whether to blur the media until the viewer shows it. */
    sensitive: boolean;
    /** The status's page, when it has one, where media past the shown ones can be seen. */
    href?: string;
};

let { id, items, sensitive, href }: Props = $props();

const revealed = $derived(revealedMedia.has(id));
const grid = $derived(mediaLayout(items));
const covered = $derived(sensitive && !revealed);
const moreAt = $derived(moreStart(items));

// Whether the viewer shows one of these, which keeps the row mounted for focus and zoom to return to.
const keep = $derived(
    page.state.media?.items.some(({ id }) => items.some((item) => item.id === id)) ?? false,
);

// The viewer is a history entry so that Back closes it. History copies its state, so a snapshot.
const open = (at: number): void => {
    pushState("", { media: { items: $state.snapshot(viewerItems(items)), index: at } });
};

// Plays a gif only while it is shown and motion is welcome. A refused play leaves it still.
const animate = (video: HTMLVideoElement): void => {
    if (covered || prefersReducedMotion.current) video.pause();
    else video.play().catch(() => {});
};
</script>

{#snippet picture(item: MediaAttachment)}
    {#if item.type === "gifv"}
        <video
    class="status-media__picture"
    src={item.url ?? undefined}
    poster={item.preview_url ?? undefined}
    aria-label={item.description || "Animated image"}
    loop
    muted
    playsinline
    {@attach animate}
></video>
    {:else}
        <img
    class="status-media__picture"
    src={item.preview_url ?? item.url ?? undefined}
    alt={item.description ?? ""}
    loading="lazy"
/>
    {/if}
{/snippet}

{#if grid.shown.length > 0}
    <div class="status-media" data-feed-keep={keep ? "" : undefined}>
        <ul
            class="status-media__grid status-media__grid--{grid.layout}"
            inert={covered}
        >
            {#each grid.shown as item, index (item.id)}
                <li class="status-media__item" data-media={item.id}>
                    {#if item.type === "image" || item.type === "gifv"}
                        {@const at = viewerIndex(items, item)}
                        {#if at === undefined || (grid.more > 0 && index === grid.shown.length - 1)}
                            {@render picture(item)}
                        {:else}
                            <button
                                type="button"
                                class="status-media__open"
                                aria-label={item.description ||
                                (item.type === "gifv" ? "Open GIF" : "Open image")}
                                onclick={() => open(at)}
                            >
                                {@render picture(item)}
                            </button>
                        {/if}
                    {:else if item.type === "video"}
                        <!-- svelte-ignore a11y_media_has_caption (the API has no captions) -->
                        <video
                            class="status-media__picture status-media__picture--contain"
                            src={item.url ?? undefined}
                            poster={item.preview_url ?? undefined}
                            aria-label={item.description || "Video"}
                            controls
                            preload="metadata"
                            playsinline
                        ></video>
                    {:else if item.type === "audio"}
                        <audio
                            class="status-media__audio"
                            src={item.url ?? undefined}
                            aria-label={item.description || "Audio"}
                            controls
                            preload="none"
                        ></audio>
                    {:else}
                        <a
                            class="status-media__file"
                            href={item.url ?? item.remote_url ?? undefined}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            {item.description || "Open attachment"}
                        </a>
                    {/if}
                    {#if item.description && hasPicture(item.type)}
                        <details>
                            <summary class="status-media__alt image-label hit-area">ALT</summary>
                            <!-- svelte-ignore a11y_no_noninteractive_tabindex: The keyboard scrolls a long caption, and Safari doesn't focus scrollers. -->
                            <p
                                class="status-media__caption"
                                role="region"
                                aria-label="Alt text"
                                tabindex="0"
                            >
                                {item.description}
                            </p>
                        </details>
                    {/if}
                    {#if grid.more > 0 && index === grid.shown.length - 1}
                        {#snippet more()}
                            +{grid.more}
                            <span class="visually-hidden">
                                more {grid.more === 1 ? "attachment" : "attachments"}
                            </span>
                        {/snippet}
                        {#if moreAt === undefined}
                            <svelte:element
                                this={href === undefined ? "span" : "a"}
                                class="status-media__more"
                                {href}>{@render more()}</svelte:element>
                        {:else}
                            <button
                                type="button"
                                class="status-media__more"
                                onclick={() => open(moreAt)}
                            >
                                {@render more()}
                            </button>
                        {/if}
                    {/if}
                </li>
            {/each}
        </ul>

        {#if covered}
            <button type="button" class="status-media__cover" onclick={() => revealedMedia.add(id)}>
                <span class="status-media__cover-label">
                    <Eye size={20} aria-hidden="true" />
                    Show sensitive media
                </span>
            </button>
        {:else if sensitive}
            <Button
                variant="soft"
                class="status-media__hide"
                onclick={() => revealedMedia.delete(id)}
            >
                <EyeOff size={16} aria-hidden="true" />
                Hide media
            </Button>
        {/if}
    </div>
{/if}

<style>
@layer components {
    .status-media {
        --status-media-gap: var(--space-0);
        position: relative;
        overflow: hidden;
        border-radius: var(--radius-lg);
        outline: var(--line) solid var(--image-outline);
        outline-offset: calc(-1 * var(--line));
    }

    .status-media__grid {
        display: grid;
        grid-template: 1fr 1fr / 1fr 1fr;
        gap: var(--status-media-gap);
        aspect-ratio: 16 / 9;
        scale: 1;
        transition:
            filter var(--duration-spring) var(--ease-out),
            scale var(--duration-spring) var(--ease-out);

        &[inert] {
            filter: blur(var(--blur-cover));
            /* Pushes the blur's faded edge outside the clip. */
            scale: 1.15;
        }
    }

    .status-media__grid--3,
    .status-media__grid--4 {
        aspect-ratio: 4 / 3;
    }

    .status-media__grid--flow {
        display: flex;
        flex-direction: column;
        aspect-ratio: auto;
    }

    .status-media__grid--1 > .status-media__item {
        grid-area: 1 / 1 / 3 / 3;
    }

    .status-media__grid--2 > .status-media__item,
    .status-media__grid--3 > .status-media__item:first-child {
        grid-row: 1 / 3;
    }

    .status-media__item {
        position: relative;
        min-width: 0;
        min-height: 0;
        background: var(--soft);
    }

    .status-media__alt {
        position: absolute;
        inset-block-end: var(--space-2);
        inset-inline-start: var(--space-2);
        z-index: 1;
        list-style: none;
        cursor: pointer;

        &::-webkit-details-marker {
            display: none;
        }

        /* From the picture's corner, which clips it. */
        &::after {
            --reach: min(0px, calc(100% + var(--space-2) - var(--size-target)));

            inset-block: var(--reach) calc(-1 * var(--space-2));
            inset-inline: calc(-1 * var(--space-2)) var(--reach);
        }

        details[open] > & {
            background: var(--on-image);
            color: var(--image-label);
        }
    }

    .status-media__caption {
        position: absolute;
        inset: 0 0 auto;
        z-index: 1;
        max-height: calc(100% - 2.5rem);
        margin: 0;
        padding: var(--space-2) var(--space-3);
        overflow-y: auto;
        background: var(--image-label);
        color: var(--on-image);
        white-space: pre-wrap;
        overflow-wrap: anywhere;

        /* Inside the tile, which clips the ring. */
        &:focus-visible {
            outline-offset: calc(-1 * var(--focus-width));
        }
    }

    .status-media__more {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        background: var(--image-dim);
        color: var(--on-image);
        text-decoration: none;
    }

    .status-media__open {
        display: block;
        width: 100%;
        height: 100%;
    }

    .status-media__open,
    .status-media__more,
    .status-media__cover {
        &:focus-visible {
            outline-offset: calc(-1 * var(--focus-width));
        }
    }

    .status-media__picture {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: cover;
    }

    .status-media__picture--contain {
        object-fit: contain;
    }

    .status-media__audio {
        display: block;
        width: 100%;
    }

    .status-media__file {
        display: block;
        padding: var(--space-3);
        overflow-wrap: anywhere;
    }

    .status-media__cover-label {
        --edge: var(--border);

        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
        min-height: var(--size-control);
        padding: 0 var(--space-3);
        border: var(--line) solid var(--edge);
        border-radius: var(--radius-md);
        box-shadow: var(--edge-ring);
        background: var(--surface);
        transition: scale var(--duration-press) var(--ease-out);
    }

    .status-media__cover:active .status-media__cover-label {
        scale: var(--scale-press);
    }

    .status-media__cover {
        position: absolute;
        inset: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        background: color-mix(in srgb, var(--surface) 55%, transparent);
        color: var(--text);
        transition: background-color var(--duration-fast) var(--ease-out);

        @media (hover: hover) {
            &:hover {
                background: color-mix(in srgb, var(--surface) 70%, transparent);
            }
        }
    }

    .status-media :global(.status-media__hide) {
        --button-fill: color-mix(in srgb, var(--surface) 85%, transparent);
        --edge: transparent;

        position: absolute;
        inset-block-start: var(--space-2);
        inset-inline-start: var(--space-2);
        max-inline-size: calc(100% - 2 * var(--space-2));
    }
}
</style>
