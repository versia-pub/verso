<script lang="ts">
import Check from "@lucide/svelte/icons/check";
import LoaderCircle from "@lucide/svelte/icons/loader-circle";
import TriangleExclamationPoint from "@lucide/svelte/icons/triangle-exclamation-point";
import { Menu } from "../../ui/menu/mod.ts";
import type { PendingUpload } from "./composer-uploads.svelte.ts";
import type { Draft } from "./drafts.ts";
import { objectPosition } from "./focus.ts";
import MediaIcon from "./media-icon.svelte";
import { capitalised, type MediaDialogKind, mediaNoun, showsPreview } from "./media-labels.ts";
import MediaMenu from "./media-menu.svelte";

type Props = {
    /** The attached media this tile shows. Leave it out for an `upload`. */
    item?: Draft["media"][number];
    /** The upload this tile shows while it is going up. */
    upload?: PendingUpload;
    /** Where `item` is among the draft's media, from 0. */
    index?: number;
    /** Called when the viewer picks an action from the tile's menu. */
    onChoose?: (action: MediaDialogKind | "remove") => void;
    /** Called with -1 or 1 when the viewer asks to move `item` one place earlier or later. */
    onMove?: (by: -1 | 1) => void;
};

let { item, upload, index = 0, onChoose, onMove }: Props = $props();

const described = $derived(item !== undefined && item.description.trim() !== "");
const previewable = $derived(item !== undefined && showsPreview(item.type, item.previewUrl));
const label = $derived(
    item === undefined ? "" : `${capitalised(mediaNoun(item.type))} ${index + 1}`,
);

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
                    <span
                        class="media-tile__badge"
                        class:media-tile__badge--missing={!described}
                        aria-hidden="true"
                    >
                        {#if described}
                            ALT <Check size={14} />
                        {:else}
                            <TriangleExclamationPoint size={14} /> No alt
                        {/if}
                    </span>
                </button>
                <MediaMenu
                    {label}
                    {described}
                    {previewable}
                    onChoose={(action) => onChoose?.(action)}
                />
            {/snippet}
        </Menu>
</div>
{:else if upload !== undefined}
    <div class="media-tile media-tile--pending">
        {#if upload.type.startsWith("image/")}
            <img class="media-tile__image" src={upload.preview} alt="" />
        {/if}
        <span class="media-tile__spinner" aria-hidden="true">
            <LoaderCircle size={28} />
        </span>
        <span class="media-tile__stage" aria-hidden="true">
            {upload.stage === "uploading" ? "Uploading…" : "Processing…"}
        </span>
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

    .media-tile--pending .media-tile__image {
        opacity: 0.4;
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
    }

    /* Text over the image. */
    .media-tile__badge,
    .media-tile__stage {
        padding: 2px var(--space-2);
    }

    @keyframes media-tile-spin {
        to {
            rotate: 1turn;
        }
    }
}
</style>
