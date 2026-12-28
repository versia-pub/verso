<script lang="ts">
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { flushSync } from "svelte";
import { setLink } from "./editor/commands.ts";
import { makeFormats, toggleLink } from "./formats.ts";
import LinkField from "./link-field.svelte";
import { type Anchor, floatNear } from "./placement.ts";
import Button from "../../ui/button.svelte";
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

/** What the Link button does, for the selection the bubble shows for. */
export const link = (): void => {
    if (view === undefined || !hasSelection) return;

    // The bubble is inert while the selection is scrolled out of view, and couldn't take focus.
    view.dispatch(view.state.tr.scrollIntoView());
    flushSync();
    toggleLink(view, openLink);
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
    if (event.key === "k" && (event.ctrlKey || event.metaKey)) link();
    else if (event.key === "Escape" || (event.key === "Tab" && event.shiftKey)) view?.focus();
    else return;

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
    class={["popover-surface format-bubble", linking && "format-bubble--linking"]}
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
        hidden={linking}
        onkeydown={onToolbarKey}
        {@attach rove(".format-bubble__button", "horizontal")}
    >
        {#each formats as format, index (format.label)}
            <Button
                variant="icon"
                class="format-bubble__button"
                aria-label={format.label}
                aria-pressed={editorState !== undefined && format.pressed(editorState)}
                tabindex={index === roving ? 0 : -1}
                onfocus={() => (roving = index)}
                onclick={format.run}
            >
                <format.icon size={20} aria-hidden="true" />
            </Button>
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
        /* Its width doesn't depend on where it was last, and leaves 8px at both sides. */
        inline-size: max-content;
        max-inline-size: calc(100% - 16px);
        padding: var(--space-1);
        border-radius: var(--radius-lg);
        overflow: visible;
    }

    .format-bubble--linking {
        inline-size: 20rem;
    }

    .format-bubble__toolbar {
        --button-size: var(--size-target);

        display: flex;
        flex-wrap: wrap;
        gap: var(--space-1);

        &[hidden] {
            display: none;
        }
    }
}
</style>
