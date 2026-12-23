<script lang="ts">
import { z } from "zod";
import { deviceStore, stored } from "../../session/stored.ts";
import { clampHeight, heightForKey, type HeightRange } from "./body-height.ts";

type Props = {
    /** The text area it resizes, which has an id and sits in a dialog. */
    body: HTMLElement;
};

let { body }: Props = $props();

/** The body's rendered height and the range it can be set to, in whole px. */
type Size = HeightRange & { readonly height: number };

type Drag = {
    readonly pointerId: number;
    /** Where the pointer went down. */
    readonly y: number;
    /** The size when it did. */
    readonly from: Size;
    /** The height it has set, if the pointer has moved. */
    readonly to?: number;
};

/** How far a press can stray, in px, and still count towards a double-click. */
const slack = 4;

const savedHeight = stored(deviceStore(), "verso.composer-height", z.number().positive(), 0);

let size = $state.raw<Size>({ height: 0, min: 0, max: 0 });
let drag = $state.raw<Drag>();
let lastPressDragged = false;

// Blocked or full storage only loses the memory.
const readHeight = (): number => {
    try {
        return savedHeight.get();
    } catch {
        return 0;
    }
};

const saveHeight = (height: number | "auto"): void => {
    try {
        if (height === "auto") savedHeight.remove();
        else savedHeight.set(height);
    } catch {
        // See readHeight.
    }
};

const measure = (): Size => {
    const dialog = body.closest("dialog");
    const height = body.getBoundingClientRect().height;
    const min = Number.parseFloat(getComputedStyle(body).minHeight);
    // The body can take what the dialog has left to grow before its max-height.
    const spare = dialog === null ? 0 : Number.parseFloat(getComputedStyle(dialog).maxHeight) -
        dialog.getBoundingClientRect().height;

    return {
        height: Math.round(height),
        min: Math.round(min),
        max: Math.round(Math.max(min, height + spare)),
    };
};

const update = (): void => void (size = measure());

const apply = (height: number | "auto"): void => {
    if (height === "auto") body.style.removeProperty("height");
    else body.style.height = `${height}px`;

    update();
};

const choose = (height: number | "auto"): void => {
    apply(height);
    saveHeight(height);
};

/** Restores the saved height and follows the sizes the range comes from. */
const follow = (): () => void => {
    const node = body;
    const height = readHeight();
    // Kept even if the window is too short for it: flex shrinks the body until there is room.
    if (height > 0) node.style.height = `${height}px`;

    const observer = new ResizeObserver(update);
    observer.observe(node);
    const dialog = node.closest("dialog");
    if (dialog !== null) observer.observe(dialog);

    return () => {
        observer.disconnect();
        node.style.removeProperty("height");
    };
};

const startDrag = (event: PointerEvent & { currentTarget: HTMLElement }): void => {
    if (event.button !== 0 || drag !== undefined) return;

    // Keeps the drag from selecting text, and focus where it is.
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag = { pointerId: event.pointerId, y: event.clientY, from: measure() };
};

const moveDrag = (event: PointerEvent): void => {
    if (drag?.pointerId !== event.pointerId) return;

    const to = clampHeight(drag.from.height + event.clientY - drag.y, drag.from);
    // Setting the height it has would pin an automatic one, or lose a saved one the window cuts.
    if (drag.to === undefined && to === drag.from.height) return;

    drag = { ...drag, to };
    apply(to);
};

// Capture ends after `pointerup` and `pointercancel` too.
const endDrag = (event: PointerEvent): void => {
    if (drag?.pointerId !== event.pointerId) return;

    if (drag.to !== undefined) saveHeight(drag.to);
    lastPressDragged = Math.abs((drag.to ?? drag.from.height) - drag.from.height) > slack;
    drag = undefined;
};

// A click and then a quick drag also end in `dblclick`.
const onDoubleClick = (): void => {
    if (!lastPressDragged) choose("auto");
};

const onKey = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;

    const current = measure();
    const height = heightForKey(event.key, current.height, current);
    if (height === undefined) return;

    event.preventDefault();
    // See moveDrag.
    if (height !== current.height) choose(height);
};
</script>

<!-- The window's height moves the maximum without resizing either element. -->
<svelte:window onresize={update} />

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions: A focusable separator is a widget. -->
<div
    class="body-resizer"
    class:body-resizer--dragging={drag !== undefined}
    role="separator"
    tabindex="0"
    aria-orientation="horizontal"
    aria-label="Resize the text area"
    aria-controls={body.id}
    aria-valuemin={size.min}
    aria-valuemax={size.max}
    aria-valuenow={size.height}
    {@attach follow}
    onpointerdown={startDrag}
    onpointermove={moveDrag}
    onlostpointercapture={endDrag}
    onkeydown={onKey}
    ondblclick={onDoubleClick}
></div>

<style>
@layer components {
    /* The negative margin keeps it out of the layout, over the side padding of what follows. */
    .body-resizer {
        position: relative;
        flex: none;
        align-self: flex-end;
        width: 24px;
        height: 24px;
        margin-block-end: -24px;
        color: var(--muted);
        cursor: ns-resize;
        touch-action: none;
        -webkit-user-select: none;
        user-select: none;
        -webkit-tap-highlight-color: transparent;
        transition: color var(--duration-fast) var(--ease-out);

        /* Borders, not a background, which forced colours would drop. */
        &::before,
        &::after {
            position: absolute;
            height: 2px;
            border: 1px solid;
            border-radius: var(--radius-pill);
            content: "";
            rotate: -45deg;
        }

        &::before {
            top: 9.5px;
            left: 6.5px;
            width: 12px;
        }

        &::after {
            top: 12px;
            left: 11px;
            width: 8px;
        }

        &:dir(rtl) {
            scale: -1 1;
        }

        /* Inside the box, since the dialog's edge would clip an outer ring. */
        &:focus-visible {
            /* Not at rest: hit testing would cut the corners off the 24px target. */
            border-radius: var(--radius-xs);
            outline-offset: calc(-1 * var(--focus-width));
        }

        &.body-resizer--dragging {
            color: var(--text);
        }

        @media (hover: hover) {
            &:hover {
                color: var(--text);
            }
        }
    }
}
</style>
