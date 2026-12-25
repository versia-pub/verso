<script lang="ts">
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { setLink } from "./editor/commands.ts";
import { makeFormats } from "./formats.ts";
import LinkField from "./link-field.svelte";
import { type Anchor, floatNear } from "./placement.ts";
import { rove } from "../../ui/roving.ts";

type Props = {
    view: EditorView | undefined;
    editorState: EditorState | undefined;
    /** Whether the editor has focus. */
    focused: boolean;
};

let { view, editorState, focused }: Props = $props();

let within = $state(false);
let linking = $state(false);
let invalid = $state(false);
let address = $state("");
let roving = $state(0);

const formats = makeFormats(() => view, () => openLink());

const hasSelection = $derived(
    editorState !== undefined && !editorState.selection.empty &&
        editorState.doc.textBetween(editorState.selection.from, editorState.selection.to).trim() !==
            "",
);
const visible = $derived(hasSelection && (focused || within));

// The bubble starts at the selection's left edge, so formatting doesn't move it.
// It sits above the selection, or below it near the top of the viewport.
const anchor = (): Anchor | undefined => {
    if (!visible || view === undefined || editorState === undefined) return undefined;

    const { from, to } = editorState.selection;
    const start = view.coordsAtPos(from);
    const end = view.coordsAtPos(to);

    return {
        left: Math.min(start.left, end.left),
        top: Math.min(start.top, end.top),
        bottom: Math.max(start.bottom, end.bottom),
    };
};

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
    if (event.key !== "Escape") return;

    view?.focus();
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

const onFocusOut = (event: FocusEvent & { currentTarget: HTMLElement }): void => {
    if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) {
        return;
    }

    within = false;
    linking = false;
};
</script>

<div
    class="popover-surface format-bubble"
    popover="manual"
    {@attach floatNear(anchor, "above", () => view?.dom)}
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
        {@attach rove(".format-bubble__button", "horizontal")}
    >
        {#each formats as format, index (format.label)}
            <button
                type="button"
                class="format-bubble__button"
                aria-label={format.label}
                aria-pressed={editorState !== undefined && format.pressed(editorState)}
                tabindex={index === roving ? 0 : -1}
                onfocus={() => (roving = index)}
                onclick={format.run}
            >
                <format.icon size={20} aria-hidden="true" />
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

        padding: var(--space-1);
        border: 1px solid color-mix(in srgb, var(--bubble-text) 14%, transparent);
        border-radius: var(--radius-lg);
        background: var(--bubble-bg);
        color: var(--bubble-text);
        overflow: visible;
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
        border-radius: var(--radius-md);
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &[aria-pressed="true"] {
            background: var(--accent);
            color: var(--on-accent);
        }

        &:focus-visible {
            outline-color: var(--bubble-text);
            outline-offset: calc(-1 * var(--focus-width));
        }

        &:active {
            scale: var(--scale-press);
        }
    }

    @media (hover: hover) {
        .format-bubble__button:not([aria-pressed="true"]):hover {
            background: color-mix(in srgb, var(--bubble-text) 16%, transparent);
        }

        .format-bubble__button[aria-pressed="true"]:hover {
            background: var(--accent-hover);
        }
    }

    .format-bubble__button:not([aria-pressed="true"]):active {
        background: color-mix(in srgb, var(--bubble-text) 24%, transparent);
    }

    .format-bubble__button[aria-pressed="true"]:active {
        background: var(--accent-press);
    }
}
</style>
