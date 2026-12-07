<script lang="ts">
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { setLink } from "./editor/commands.ts";
import { makeFormats } from "./formats.ts";
import LinkField from "./link-field.svelte";
import { placeNear } from "./placement.ts";
import { nextIndex } from "./roving.ts";

type Props = {
    view: EditorView | undefined;
    editorState: EditorState | undefined;
    /** Whether the editor has focus. */
    focused: boolean;
};

let { view, editorState, focused }: Props = $props();

/** The distance between the selection and the bubble, and the least left to the viewport's edge. */
const GAP = 8;

let bubble = $state<HTMLElement>();
let width = $state(0);
let height = $state(0);
let within = $state(false);
let linking = $state(false);
let invalid = $state(false);
let address = $state("");
let roving = $state(0);
// Counts scrolls and resizes, which move the selection on screen.
let moved = $state(0);

const formats = makeFormats(() => view, () => openLink());

const hasSelection = $derived(
    editorState !== undefined && !editorState.selection.empty &&
        editorState.doc.textBetween(editorState.selection.from, editorState.selection.to).trim() !==
            "",
);
const visible = $derived(hasSelection && (focused || within));

// The bubble starts at the selection's left edge, so formatting doesn't move it.
// It sits above the selection, or below it near the top of the viewport.
const position = $derived.by(() => {
    void moved;
    if (!visible || view === undefined || editorState === undefined) return undefined;

    const { from, to } = editorState.selection;
    const start = view.coordsAtPos(from);
    const end = view.coordsAtPos(to);

    return placeNear(
        {
            left: Math.min(start.left, end.left),
            top: Math.min(start.top, end.top),
            bottom: Math.max(start.bottom, end.bottom),
        },
        { width, height },
        { width: innerWidth, height: innerHeight },
        GAP,
        "above",
    );
});

$effect(() => {
    if (bubble === undefined) return;

    if (position === undefined) {
        if (bubble.matches(":popover-open")) bubble.hidePopover();
    } else if (!bubble.matches(":popover-open")) {
        bubble.showPopover();
    }
});

const openLink = (): void => {
    address = "";
    invalid = false;
    linking = true;
};

const applyLink = (): void => {
    if (view === undefined || !setLink(address)(view.state, view.dispatch)) {
        invalid = true;

        return;
    }

    linking = false;
    view.focus();
};

const cancelLink = (): void => {
    linking = false;
    view?.focus();
};

const onToolbarKey = (event: KeyboardEvent): void => {
    const buttons = [...(bubble?.querySelectorAll<HTMLElement>(".format-bubble__button") ?? [])];
    const index = buttons.indexOf(event.target as HTMLElement);
    const next = index === -1
        ? undefined
        : nextIndex(index, buttons.length, event.key, "horizontal");

    if (event.key === "Escape") {
        view?.focus();
    } else if (next !== undefined) {
        roving = next;
        buttons[next].focus();
    } else {
        return;
    }

    event.preventDefault();
};

// Keeps the selection: a click on a button must not move focus out of the editor.
const keepSelection = (node: HTMLElement): () => void => {
    const onmousedown = (event: MouseEvent): void => {
        if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
    };
    node.addEventListener("mousedown", onmousedown);

    return () => node.removeEventListener("mousedown", onmousedown);
};

const onFocusOut = (event: FocusEvent): void => {
    if (event.relatedTarget instanceof Node && bubble?.contains(event.relatedTarget)) return;

    within = false;
    linking = false;
};
</script>

<svelte:window onscroll={() => moved++} onresize={() => moved++} />

<div
    bind:this={bubble}
    bind:clientWidth={width}
    bind:clientHeight={height}
    class="format-bubble"
    popover="manual"
    style:left={position && `${position.left}px`}
    style:top={position && `${position.top}px`}
    {@attach keepSelection}
    onfocusin={() => (within = true)}
    onfocusout={onFocusOut}
>
    <div
        class="format-bubble__toolbar"
        role="toolbar"
        aria-label="Format selection"
        tabindex="-1"
        onkeydown={onToolbarKey}
    >
        {#each formats as format, index (format.label)}
            <button
                type="button"
                class="format-bubble__button"
                aria-label={format.label}
                aria-pressed={editorState !== undefined && format.pressed(editorState)}
                tabindex={index === roving ? 0 : -1}
                onclick={format.run}
            >
                <format.icon size={18} aria-hidden="true" />
            </button>
        {/each}
    </div>

    {#if linking}
        <LinkField
            bind:value={address}
            {invalid}
            onInput={() => (invalid = false)}
            apply={applyLink}
            cancel={cancelLink}
        />
    {/if}
</div>

<style>
@layer components {
    .format-bubble {
        --bubble-bg: var(--on-accent);
        --bubble-text: var(--on-inverse);

        position: fixed;
        inset: auto;
        margin: 0;
        padding: var(--space-1);
        border: 1px solid transparent;
        border-radius: var(--radius-lg);
        background: var(--bubble-bg);
        color: var(--bubble-text);
        box-shadow: var(--shadow-pop);
        overflow: visible;
        transition:
            opacity var(--duration-base) var(--ease-out),
            display var(--duration-base) allow-discrete,
            overlay var(--duration-base) allow-discrete;

        &:not(:popover-open) {
            opacity: 0;
        }

        @starting-style {
            &:popover-open {
                opacity: 0;
            }
        }
    }

    .format-bubble__toolbar {
        display: flex;
        gap: var(--space-1);
    }

    .format-bubble__button {
        display: grid;
        place-items: center;
        width: var(--size-target);
        height: var(--size-target);
        padding: 0;
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        color: inherit;
        cursor: pointer;
        transition: background-color var(--duration-fast) var(--ease-out);

        &[aria-pressed="true"] {
            background: var(--accent);
            color: var(--on-accent);
        }

        &:focus-visible {
            outline-color: var(--bubble-text);
            outline-offset: -3px;
        }
    }

    @media (hover: hover) {
        .format-bubble__button:not([aria-pressed="true"]):hover {
            background: color-mix(in srgb, var(--bubble-text) 16%, transparent);
        }
    }
}
</style>
