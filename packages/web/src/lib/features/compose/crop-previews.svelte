<script lang="ts">
import Button from "../../ui/button.svelte";
import { type Focus, objectPosition } from "./focus.ts";

type Props = {
    /** The picture the previews crop. */
    src: string;
    /** Where the focus point is now, or `null` for the centre. */
    focus: Focus | null;
    /** Called when the viewer resets the focus point to the centre. */
    onCenter: () => void;
};

let { src, focus, onCenter }: Props = $props();

const centred = $derived(focus === null || (focus.x === 0 && focus.y === 0));

const center = (): void => {
    if (!centred) onCenter();
};
</script>

{#snippet preview(label: string, shape: "wide" | "square")}
    <figure class="crop-previews__item">
    <span class="crop-previews__frame crop-previews__frame--{shape}">
        <img
            class="crop-previews__image"
            {src}
            alt=""
            style:object-position={objectPosition(focus)}
        />
    </span>
    <figcaption class="crop-previews__label">{label}</figcaption>
</figure>
{/snippet}

<div class="crop-previews">
    {@render preview("Wide", "wide")}
    {@render preview("Square", "square")}
</div>
<!-- aria-disabled keeps focus on the button once the focus point is at the centre. -->
<Button variant="soft" aria-disabled={centred} onclick={center}>Centre</Button>

<style>
@layer components {
    .crop-previews {
        --crop-previews-height: 5.5rem;

        display: flex;
        flex-wrap: wrap;
        gap: var(--space-4);
        align-items: flex-end;

        @media (width >= 43.75em) {
            flex-direction: column;
            align-items: flex-start;
        }
    }

    .crop-previews__item {
        display: grid;
        flex: none;
        gap: var(--space-1);
        margin: 0;
    }

    /* One height for both, so the row lines up and only the widths differ. */
    .crop-previews__frame {
        display: block;
        block-size: var(--crop-previews-height);
        border-radius: var(--radius-md);
        overflow: hidden;

        &.crop-previews__frame--wide {
            aspect-ratio: 16 / 9;
        }

        &.crop-previews__frame--square {
            aspect-ratio: 1;
        }
    }

    .crop-previews__image {
        display: block;
        inline-size: 100%;
        block-size: 100%;
        outline: 1px solid var(--image-outline);
        outline-offset: -1px;
        object-fit: cover;
    }

    .crop-previews__label {
        color: var(--muted);
        font-size: var(--text-sm);
    }
}
</style>
