<script lang="ts" generics="T">
import type { EditorView } from "prosemirror-view";
import type { Snippet } from "svelte";
import { counted } from "../../ui/status/labels.ts";
import { type Anchor, floatNear } from "./placement.ts";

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

const open = $derived(items.length > 0);
const announcement = $derived(open ? counted(items.length, noun) : "");

const anchor = (): Anchor | undefined =>
    open && view !== undefined && to !== undefined ? view.coordsAtPos(to) : undefined;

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

<span class="visually-hidden" role="status">{announcement}</span>
<!-- The editor keeps focus, so the list is never focused. -->
<!-- svelte-ignore a11y_interactive_supports_focus -->
<div
    id={listId}
    class="popover-surface editor-popup"
    role="listbox"
    aria-label={label}
    popover="manual"
    style:--list-width="min({listWidth}, calc(100vw - 2 * var(--space-4)))"
    {@attach floatNear(anchor, "below", () => view?.dom)}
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
        padding: var(--space-2);
        /* The rows' radius plus this padding, so the corners nest. */
        border-radius: var(--radius-xl);
    }

    .editor-popup__option {
        display: flex;
        align-items: center;
        min-height: var(--size-target);
        padding: 0 var(--space-3);
        border-radius: var(--radius-md);
        cursor: pointer;
        transition: background-color var(--duration-fast) var(--ease-out);

        @media (hover: hover) {
            &:hover {
                background: var(--hover);
            }
        }

        &[aria-selected="true"] {
            background: var(--soft);

            /* Forced colors drop the background. */
            @media (forced-colors: active) {
                outline: 1px solid Highlight;
            }
        }

        &:active {
            background: var(--press);
        }
    }
}
</style>
