<script lang="ts">
import { type Focus, focusAt, focusPosition, nudgedFocus } from "./focus.ts";

type Props = {
    /** The picture to choose from. */
    src: string;
    /** Where the focus point is now, or `null` for the centre. */
    focus: Focus | null;
    /** The id of the text that explains how to use it. */
    hintId: string;
    onChange: (focus: Focus) => void;
};

let { src, focus, hintId, onChange }: Props = $props();

const step = 0.1;
const nudges: Readonly<Record<string, readonly [number, number]>> = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, step],
    ArrowDown: [0, -step],
};

let picture = $state<HTMLElement>();
let marker = $state<HTMLButtonElement>();
let width = $state(0);
let height = $state(0);
let dragging = $state(false);

// Hidden until the picture has loaded and its shape is known, so it doesn't change shape on show.
// The picture is as big as it can be in the space, so the marker lines up.
const ratio = $derived(width > 0 && height > 0 ? width / height : 1);
const position = $derived(focusPosition(focus));

/** Puts focus on the marker, which the arrow keys move. */
export const focusMarker = (): void => marker?.focus();

const choose = (event: PointerEvent): void => {
    const box = picture?.getBoundingClientRect();
    if (box === undefined) return;

    onChange(focusAt(event.clientX - box.left, event.clientY - box.top, box.width, box.height));
};
</script>

<!-- svelte-ignore a11y_no_static_element_interactions: The marker is the keyboard path to this. -->
<div
    bind:this={picture}
    class="focus-picker"
    style:--ratio={ratio}
    style:visibility={width === 0 ? "hidden" : undefined}
    onpointerdown={(event) => {
        if (event.button !== 0) return;

        event.currentTarget.setPointerCapture(event.pointerId);
        dragging = true;
        choose(event);
    }}
    onpointermove={(event) => {
        if (dragging) choose(event);
    }}
    onpointerup={() => (dragging = false)}
    onpointercancel={() => (dragging = false)}
>
    <img
        class="focus-picker__image"
        {src}
        alt=""
        draggable="false"
        bind:naturalWidth={width}
        bind:naturalHeight={height}
    />
    <button
        bind:this={marker}
        type="button"
        class="focus-picker__marker"
        style:left={position.left}
        style:top={position.top}
        aria-label="Focus point"
        aria-describedby={hintId}
        aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
        onkeydown={(event) => {
            const nudge = nudges[event.key];
            if (nudge === undefined) return;

            event.preventDefault();
            onChange(nudgedFocus(focus, nudge[0], nudge[1]));
        }}
    ></button>
</div>

<style>
@layer components {
    .focus-picker {
        --focus-marker-size: 28px;

        position: relative;
        /* As big as the pane around it allows, so its box is the image. */
        inline-size: min(100cqi, 100cqb * var(--ratio));
        aspect-ratio: var(--ratio);
        border-radius: var(--radius-md);
        background: var(--soft);
        cursor: crosshair;
        touch-action: none;
        user-select: none;
    }

    .focus-picker__image {
        display: block;
        inline-size: 100%;
        block-size: 100%;
        border-radius: inherit;
        outline: 1px solid var(--image-outline);
        outline-offset: -1px;
        object-fit: contain;
        pointer-events: none;
    }

    .focus-picker__marker {
        position: absolute;
        box-sizing: border-box;
        inline-size: var(--focus-marker-size);
        block-size: var(--focus-marker-size);
        padding: 0;
        border: 3px solid var(--on-inverse);
        border-radius: var(--radius-pill);
        background: transparent;
        box-shadow:
            0 0 0 1px color-mix(in srgb, var(--on-accent) 55%, transparent),
            0 2px 8px color-mix(in srgb, var(--on-accent) 70%, transparent),
            inset 0 0 0 1px color-mix(in srgb, var(--on-accent) 55%, transparent);
        translate: -50% -50%;
        cursor: inherit;

        &:focus-visible {
            outline: 2px solid var(--on-inverse);
            outline-offset: 3px;
        }
    }
}
</style>
