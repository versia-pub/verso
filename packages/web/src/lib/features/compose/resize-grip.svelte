<script lang="ts">
import { dragExtra, keyExtra, maxExtraFor } from "./composer-height.ts";

type Props = {
    /** How many px the editor is taller than by default. */
    value?: number;
    /** Called once a drag, a key press or a reset has set the height. */
    onCommit: (value: number) => void;
};

let { value = $bindable(0), onCommit }: Props = $props();

let innerHeight = $state(window.innerHeight);
let drag: { pointer: number; y: number; start: number } | undefined = $state();

const rem = $derived.by(() => {
    // Read again with the window, which a zoom resizes along with the root font size.
    void innerHeight;

    return Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
});
const max = $derived(maxExtraFor(innerHeight, rem));
// A window that shrank shows the height it allows, and the stored one stays until the viewer resizes.
const shown = $derived(Math.min(value, max));

const onPointerDown = (event: PointerEvent & { currentTarget: HTMLElement }): void => {
    if (event.button !== 0) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    drag = { pointer: event.pointerId, y: event.clientY, start: shown };
};

const onPointerMove = (event: PointerEvent): void => {
    if (drag?.pointer !== event.pointerId) return;

    value = dragExtra(drag.start, drag.y, event.clientY, max);
};

const onPointerEnd = (event: PointerEvent): void => {
    if (drag?.pointer !== event.pointerId) return;

    drag = undefined;
    onCommit(value);
};

const onKeyDown = (event: KeyboardEvent): void => {
    const next = keyExtra(shown, event.key, event.shiftKey, max);
    if (next === undefined) return;

    event.preventDefault();
    value = next;
    onCommit(value);
};

const reset = (): void => {
    value = 0;
    onCommit(value);
};
</script>

<svelte:window bind:innerHeight />

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions: A focusable separator is a window splitter, which takes keys. -->
<div
    class="resize-grip"
    class:resize-grip--dragging={drag !== undefined}
    role="separator"
    aria-orientation="horizontal"
    aria-label="Resize the editor"
    aria-valuenow={shown}
    aria-valuemin={0}
    aria-valuemax={max}
    aria-valuetext={shown === 0 ? "Default height" : `${shown} pixels taller`}
    tabindex="0"
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerEnd}
    onpointercancel={onPointerEnd}
    onkeydown={onKeyDown}
    ondblclick={reset}
></div>

<style>
@layer components {
    .resize-grip {
        --resize-grip-color: color-mix(in srgb, var(--muted) 45%, transparent);

        position: relative;
        flex: none;
        inline-size: 3rem;
        block-size: 1.5rem;
        /* Into the footer's bottom padding, which holds no control. */
        margin: calc(-1 * var(--space-2)) auto 0;
        border-radius: var(--radius-pill);
        cursor: ns-resize;
        touch-action: none;
        user-select: none;

        &::before {
            content: "";
            position: absolute;
            inset: 50% 0.5rem auto;
            block-size: 4px;
            translate: 0 -50%;
            border-radius: var(--radius-pill);
            background: var(--resize-grip-color);
        }

        &:focus-visible,
        &.resize-grip--dragging {
            --resize-grip-color: var(--muted);
        }

        &:focus-visible {
            outline: 3px solid var(--focus-ring);
            outline-offset: -3px;
        }
    }

    @media (hover: hover) {
        .resize-grip:hover {
            --resize-grip-color: var(--muted);
        }
    }
}
</style>
