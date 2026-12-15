<script lang="ts" generics="T">
import type { EditorView } from "prosemirror-view";
import type { Snippet } from "svelte";
import { placeNear } from "./placement.ts";

type Props = {
    view: EditorView | undefined;
    /** Where the cursor is, which the list shows below. The list is hidden without it. */
    to: number | undefined;
    /** The rows. The list is hidden while there are none. */
    items: readonly T[];
    /** Tells the rows apart across searches. */
    itemKey: (item: T) => string;
    /** The index of the row the arrow keys are on. */
    active: number;
    /** The list's accessible name. */
    label: string;
    /** What a row is, in the singular, for the count that is announced. */
    noun: string;
    /** The list's width, as a CSS length. */
    width: string;
    onpick: (index: number) => void;
    option: Snippet<[item: T, index: number]>;
};

let { view, to, items, itemKey, active, label, noun, width: listWidth, onpick, option }: Props =
    $props();

const id = $props.id();
const listId = `${id}-list`;
/** The distance from the cursor, and the least left to the viewport's edge. */
const GAP = 8;

let list = $state<HTMLElement>();
let width = $state(0);
let height = $state(0);
// Counts scrolls and resizes, which move the cursor on screen.
let moved = $state(0);

const open = $derived(items.length > 0);
const announcement = $derived(
    open ? `${items.length} ${items.length === 1 ? noun : `${noun}s`}` : "",
);

// The size is 0 until the list is shown, so the position is made again once it is measured.
// The fade in hides that first jump.
const position = $derived.by(() => {
    void moved;
    if (!open || view === undefined || to === undefined) return undefined;

    return placeNear(
        view.coordsAtPos(to),
        { width, height },
        { width: innerWidth, height: innerHeight },
        GAP,
        "below",
    );
});

$effect(() => {
    if (list === undefined) return;

    if (position === undefined) {
        if (list.matches(":popover-open")) list.hidePopover();
    } else if (!list.matches(":popover-open")) {
        list.showPopover();
    }
});

// The editor keeps focus, so it names the row that would be taken while the list shows.
$effect(() => {
    const dom = view?.dom;
    if (dom === undefined || !open) return;

    const controls = dom.getAttribute("aria-controls");
    dom.setAttribute("aria-controls", listId);
    dom.setAttribute("aria-activedescendant", `${id}-option-${active}`);

    return () => {
        dom.removeAttribute("aria-activedescendant");
        if (controls === null) dom.removeAttribute("aria-controls");
        else dom.setAttribute("aria-controls", controls);
    };
});

$effect(() => {
    if (open) {
        document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: "nearest" });
    }
});
</script>

<svelte:window onscroll={() => moved++} onresize={() => moved++} />

<span class="visually-hidden" role="status">{announcement}</span>
<!-- The editor keeps focus, so the list is never focused. -->
<!-- svelte-ignore a11y_interactive_supports_focus -->
<div
    bind:this={list}
    bind:clientWidth={width}
    bind:clientHeight={height}
    id={listId}
    class="popover-surface editor-popup"
    role="listbox"
    aria-label={label}
    popover="manual"
    style:--list-width="min({listWidth}, calc(100vw - 2 * var(--space-4)))"
    style:left={position && `${position.left}px`}
    style:top={position && `${position.top}px`}
    onmousedown={(event) => event.preventDefault()}
>
    {#each items as item, index (itemKey(item))}
        <!-- The editor keeps focus and takes the keys, as it names the active row. -->
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus -->
        <div
            id="{id}-option-{index}"
            class="editor-popup__option"
            role="option"
            aria-selected={index === active}
            onclick={() => onpick(index)}
        >
            {@render option(item, index)}
        </div>
    {/each}
</div>

<style>
@layer components {
    .editor-popup {
        box-sizing: border-box;
        width: var(--list-width);
        max-height: 16rem;
        padding: var(--space-1);
        border-radius: var(--radius-lg);
    }

    .editor-popup__option {
        display: flex;
        align-items: center;
        min-height: var(--size-target);
        padding: 0 var(--space-3);
        border-radius: var(--radius-md);
        cursor: pointer;

        &[aria-selected="true"] {
            background: var(--soft);
        }
    }
}
</style>
