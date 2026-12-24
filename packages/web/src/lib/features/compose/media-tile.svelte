<script lang="ts">
import Check from "@lucide/svelte/icons/check";
import LoaderCircle from "@lucide/svelte/icons/loader-circle";
import X from "@lucide/svelte/icons/x";
import { Menu } from "../../ui/menu/mod.ts";
import { capitalised, mediaNoun } from "../../ui/status/labels.ts";
import type { PendingUpload } from "./composer-uploads.svelte.ts";
import type { Draft } from "./drafts.ts";
import { objectPosition } from "./focus.ts";
import MediaIcon from "./media-icon.svelte";
import { fileSize, type MediaAction, showsPreview } from "./media-labels.ts";
import MediaMenu from "./media-menu.svelte";

type Props = {
    /** The attached media this tile shows. Leave it out for an `upload`. */
    item?: Draft["media"][number];
    /** The upload this tile shows while it is going up. */
    upload?: PendingUpload;
    /** Where `item` is among the draft's media, from 0. */
    index?: number;
    /** Called when the viewer picks an action from the tile's menu or presses its X. */
    onChoose?: (action: MediaAction) => void;
    /** Called with -1 or 1 when the viewer asks to move `item` one place earlier or later. */
    onMove?: (by: -1 | 1) => void;
    /** Called when the viewer stops `upload`. */
    onCancel?: () => void;
};

let { item, upload, index = 0, onChoose, onMove, onCancel }: Props = $props();

const id = $props.id();

const described = $derived(item !== undefined && item.description.trim() !== "");
const previewable = $derived(item !== undefined && showsPreview(item.type, item.previewUrl));
const name = $derived(item === undefined ? "" : `${mediaNoun(item.type)} ${index + 1}`);
const label = $derived(capitalised(name));

// Alt and an arrow key move the tile, to the other side in a right-to-left page.
const onKeyDown = (event: KeyboardEvent & { currentTarget: HTMLElement }): void => {
    if (!event.altKey || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;

    event.preventDefault();
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    onMove?.((event.key === "ArrowRight") !== rtl ? 1 : -1);
};
</script>

{#if item !== undefined}
    <div class="media-tile">
    <Menu>
            {#snippet children(trigger)}
                <button
                    {...trigger}
                    type="button"
                    class="media-tile__button"
                    aria-label="{label}{described ? '' : ', no description'}"
                    aria-describedby={item.size === undefined ? undefined : `${id}-size`}
                    aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight"
                    onkeydown={onKeyDown}
                >
                    {#if previewable}
                        <img
                            class="media-tile__image"
                            src={item.previewUrl}
                            alt=""
                            draggable="false"
                            style:object-position={objectPosition(item.focus)}
                        />
                    {:else}
                        <span class="media-tile__icon"><MediaIcon type={item.type} size={32} /></span>
                    {/if}
                </button>
                <MediaMenu
                    {label}
                    {previewable}
                    onChoose={(action) => onChoose?.(action)}
                />
            {/snippet}
        </Menu>
    <span class="media-tile__labels" aria-hidden="true">
            <span class="media-tile__label">
                {#if described}
                    ALT <Check size={14} />
                {:else}
                    No alt
                {/if}
            </span>
            {#if item.size !== undefined}
                <span id="{id}-size" class="media-tile__label">{fileSize(item.size)}</span>
            {/if}
        </span>
    <button
        type="button"
        class="media-tile__corner"
        aria-label="Remove {name}"
        data-no-drag
        onclick={() => onChoose?.("remove")}
    >
        <X size={16} />
    </button>
</div>
{:else if upload !== undefined}
    <div class="media-tile media-tile--pending">
        {#if upload.type.startsWith("image/")}
            <img class="media-tile__image" src={upload.preview} alt="" />
        {/if}
        <span class="media-tile__spinner" aria-hidden="true">
            <LoaderCircle size={28} />
        </span>
        <span class="media-tile__labels" aria-hidden="true">
            <span id="{id}-size" class="media-tile__label">{fileSize(upload.size)}</span>
        </span>
        <button
            type="button"
            class="media-tile__corner media-tile__cancel"
            aria-label="Cancel upload of {upload.name}"
            aria-describedby="{id}-size"
            onclick={() => onCancel?.()}
        >
            <X size={16} />
        </button>
    </div>
{/if}

<style>
@layer components {
    .media-tile {
        position: relative;
        display: grid;
        place-items: center;
        aspect-ratio: 1;
        border-radius: var(--radius-lg);
        background: var(--soft);
        color: var(--muted);
    }

    .media-tile__image {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        border-radius: inherit;
        outline: 1px solid var(--image-outline);
        outline-offset: -1px;
        object-fit: cover;
    }

    .media-tile--pending {
        overflow: hidden;

        &::after {
            content: "";
            position: absolute;
            inset: 0;
            background: var(--scrim);
        }
    }

    .media-tile--pending .media-tile__image {
        filter: blur(6px);
        scale: 1.1;
    }

    .media-tile--pending .media-tile__labels {
        justify-content: end;
    }

    .media-tile__spinner {
        z-index: 1;
        display: flex;
        color: var(--on-inverse);
        animation: media-tile-spin 0.9s linear infinite;
    }

    .media-tile__button {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        border-radius: inherit;
        /* Lets the page scroll under a finger, which only a long press turns into a drag. */
        touch-action: manipulation;
        user-select: none;
        -webkit-touch-callout: none;

        /* Over the picture, which would hide a background. */
        &::after {
            content: "";
            position: absolute;
            inset: 0;
            border-radius: inherit;
            transition: background-color var(--duration-fast) var(--ease-out);
        }

        @media (hover: hover) {
            &:hover::after {
                background: var(--hover);
            }
        }

        &:active::after {
            background: var(--press);
        }
    }

    .media-tile__labels {
        position: absolute;
        inset-block-end: var(--space-2);
        inset-inline: var(--space-2);
        z-index: 1;
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: var(--space-1);
        pointer-events: none;
    }

    .media-tile__label {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
        padding: 0.125rem 0.375rem;
        border-radius: var(--radius-xs);
        background: var(--image-label);
        color: var(--on-inverse);
        font-size: var(--text-2xs);
        font-weight: 700;
        white-space: nowrap;
    }

    .media-tile__corner {
        position: absolute;
        inset-block-start: var(--space-2);
        inset-inline-end: var(--space-2);
        z-index: 1;
        display: grid;
        place-items: center;
        width: 28px;
        height: 28px;
        border-radius: 50%;
        background: var(--image-label);
        color: var(--on-inverse);
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        /* A 44px target around the smaller button. */
        &::after {
            content: "";
            position: absolute;
            inset: calc((var(--size-target) - 100%) / -2);
        }

        @media (hover: hover) {
            &:hover {
                background: color-mix(in oklab, var(--image-label) 80%, var(--on-image));
            }
        }

        &:active {
            scale: var(--scale-press);
        }

        /* White on dark, which shows on any picture. */
        &:focus-visible {
            outline: var(--focus-width) solid var(--on-image);
            outline-offset: 0;
            box-shadow: 0 0 0 calc(var(--focus-width) + 2px) var(--image-label);
        }
    }

    .media-tile__icon {
        display: flex;
    }

    @keyframes media-tile-spin {
        to {
            rotate: 1turn;
        }
    }
}
</style>
