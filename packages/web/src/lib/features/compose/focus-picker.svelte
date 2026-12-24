<script lang="ts">
import { type Focus, focusAt, focusPosition, nudgedFocus } from "./focus.ts";

type Props = {
    /** The picture to choose from. */
    src: string;
    /** Where the focus point is now, or `null` for the centre. */
    focus: Focus | null;
    /** Whether the hint on how to use it shows. */
    hint: boolean;
    /** The picture's natural width, which is 0 until it has loaded. */
    width: number;
    /** The picture's natural height, which is 0 until it has loaded. */
    height: number;
    onChange: (focus: Focus) => void;
};

let {
    src,
    focus,
    hint,
    width = $bindable(),
    height = $bindable(),
    onChange,
}: Props = $props();

const id = $props.id();

const step = 0.1;
const nudges: Readonly<Record<string, readonly [number, number]>> = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, step],
    ArrowDown: [0, -step],
};

let picture = $state<HTMLElement>();
let marker = $state<HTMLButtonElement>();
let dragging = $state(false);

const position = $derived(focusPosition(focus));

/** Puts focus on the marker, which the arrow keys move. */
export const focusMarker = (): void => marker?.focus();

const choose = (event: PointerEvent): void => {
    const box = picture?.getBoundingClientRect();
    // Until the picture loads, its box doesn't have its shape.
    if (box === undefined || width === 0) return;

    onChange(focusAt(event.clientX - box.left, event.clientY - box.top, box.width, box.height));
};
</script>

<div class="focus-picker">
    <!-- svelte-ignore a11y_no_static_element_interactions: The marker is the keyboard path to this. -->
    <div
        bind:this={picture}
        class="focus-picker__picture"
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
        <!-- Only the picture hides until it loads: the marker has to take focus and keys before. -->
        <img
            class="focus-picker__image"
            {src}
            alt=""
            draggable="false"
            style:visibility={width === 0 ? "hidden" : undefined}
            bind:naturalWidth={width}
            bind:naturalHeight={height}
        />
        <button
            bind:this={marker}
            type="button"
            class="focus-picker__marker"
            style:--focus-left={position.left}
            style:--focus-top={position.top}
            aria-label="Focus point"
            aria-describedby="{id}-hint"
            aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
            onkeydown={(event) => {
                const nudge = nudges[event.key];
                if (nudge === undefined) return;

                event.preventDefault();
                onChange(nudgedFocus(focus, nudge[0], nudge[1]));
            }}
        ></button>
    </div>
    <span id="{id}-hint" class="focus-picker__hint" class:focus-picker__hint--gone={!hint}>
        Drag the ring to what matters<span class="visually-hidden">{" or use the arrow keys"}</span>
    </span>
</div>

<style>
@layer components {
    .focus-picker {
        position: relative;
        display: grid;
        place-items: center;
        /* Sized by what is around it, so the picture can fit it. */
        container-type: size;
    }

    /* As big as fits, so its box is the picture and the marker lines up. */
    .focus-picker__picture {
        --focus-marker-size: 28px;
        --focus-marker-edge: calc(var(--focus-width) + 5px);
        /* From the marker's centre to the outside of its focus outline. */
        --focus-marker-reach: calc(var(--focus-marker-size) / 2 + var(--focus-marker-edge));

        position: relative;
        inline-size: min(100cqi, 100cqb * var(--ratio));
        aspect-ratio: var(--ratio);
        cursor: crosshair;
        touch-action: none;
        user-select: none;
    }

    .focus-picker__image {
        display: block;
        inline-size: 100%;
        block-size: 100%;
        object-fit: contain;
        pointer-events: none;
    }

    .focus-picker__marker {
        position: absolute;
        /* Stays whole at the picture's edges, and centred in one narrower than itself. */
        left: clamp(
            min(50%, var(--focus-marker-reach)),
            var(--focus-left),
            max(50%, 100% - var(--focus-marker-reach))
        );
        top: clamp(
            min(50%, var(--focus-marker-reach)),
            var(--focus-top),
            max(50%, 100% - var(--focus-marker-reach))
        );
        box-sizing: border-box;
        inline-size: var(--focus-marker-size);
        block-size: var(--focus-marker-size);
        border: 3px solid var(--on-inverse);
        border-radius: var(--radius-pill);
        box-shadow:
            0 0 0 1px color-mix(in srgb, var(--on-accent) 55%, transparent),
            0 2px 8px color-mix(in srgb, var(--on-accent) 70%, transparent),
            inset 0 0 0 1px color-mix(in srgb, var(--on-accent) 55%, transparent);
        translate: -50% -50%;
        cursor: inherit;

        &:focus-visible {
            outline: var(--focus-width) solid var(--on-image);
            outline-offset: 3px;
            /* A dark edge on both sides of the outline shows it on a pale picture. */
            box-shadow: 0 0 0 var(--focus-marker-edge) var(--image-label);
        }
    }

    .focus-picker__hint {
        position: absolute;
        inset-block-end: var(--space-3);
        inset-inline-start: var(--space-3);
        max-inline-size: calc(100% - 2 * var(--space-3));
        padding: var(--space-1) var(--space-3);
        border-radius: var(--radius-pill);
        background: var(--image-label);
        color: var(--on-image);
        font-size: var(--text-sm);
        font-weight: 600;
        pointer-events: none;
        transition: opacity var(--duration-exit) var(--ease-out);

        &.focus-picker__hint--gone {
            opacity: 0;
        }

        /* It would cover the ring. */
        @container (height < 9rem) {
            opacity: 0;
        }
    }
}
</style>
