<script lang="ts">
import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
import Button from "../../ui/button.svelte";
import { type Focus, objectPosition } from "./focus.ts";

type Props = {
    /** The picture the previews crop. */
    src: string;
    /** Where the focus point is now, or `null` for the centre. */
    focus: Focus | null;
    /** Resets the focus point to the centre. Given only while it is off centre. */
    onReset?: () => void;
};

let { src, focus, onReset }: Props = $props();
</script>

<div class="crop-previews">
    <div class="crop-previews__header">
        <p class="crop-previews__label">Crops</p>
        {#if onReset !== undefined}
            <Button variant="ghost" class="crop-previews__reset" onclick={onReset}>
                <RotateCcw size={16} aria-hidden="true" />
                <span>Reset<span class="visually-hidden">{" focus point"}</span></span>
            </Button>
        {/if}
    </div>
    <div class="crop-previews__row">
        {#each ["wide", "square"] as shape (shape)}
            <span class="crop-previews__frame crop-previews__frame--{shape}">
                <img
                    class="crop-previews__image"
                    {src}
                    alt=""
                    style:object-position={objectPosition(focus)}
                />
            </span>
        {/each}
    </div>
</div>

<style>
@layer components {
    .crop-previews {
        display: grid;
        gap: var(--space-2);
    }

    /* As tall as its label, with or without Reset. */
    .crop-previews__header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-2);
        block-size: 1.25rem;
    }

    .crop-previews__label {
        margin: 0;
        font-size: var(--text-meta);
        font-weight: 600;
        line-height: 1.25rem;
    }

    /* Short enough to clear the crops, and its label ends on the column's edge. */
    .crop-previews__header :global(.crop-previews__reset) {
        --button-padding: var(--space-2);

        position: relative;
        min-height: 1.75rem;
        margin-inline: auto calc(-1 * var(--button-padding));
        font-size: var(--text-sm);

        /* A 44px target around the smaller button. */
        &::after {
            content: "";
            position: absolute;
            inset: calc((var(--size-target) - 1.75rem) / -2) 0;
        }
    }

    /* Each grows by its ratio, so both are as tall and they fill the row. */
    .crop-previews__row {
        display: flex;
        gap: var(--space-3);
        align-items: flex-start;

        @media (width >= 43.75em) {
            max-inline-size: 18rem;
        }
    }

    .crop-previews__frame {
        flex: var(--crop-previews-ratio) 1 0;
        aspect-ratio: var(--crop-previews-ratio);
        min-inline-size: 0;
        border-radius: var(--radius-md);
        overflow: hidden;

        &.crop-previews__frame--wide {
            --crop-previews-ratio: calc(16 / 9);
        }

        &.crop-previews__frame--square {
            --crop-previews-ratio: 1;
        }
    }

    .crop-previews__image {
        display: block;
        inline-size: 100%;
        block-size: 100%;
        border-radius: inherit;
        outline: 1px solid var(--image-outline);
        outline-offset: -1px;
        object-fit: cover;
    }
}
</style>
