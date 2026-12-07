<script lang="ts">
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { afterDeleting } from "./editor/commands.ts";
import { suggestionAt, type SuggestionKeyEvent } from "./editor/suggest.ts";
import { insertIcons } from "./insert-icons.ts";
import { filterInserts, type Insert } from "./inserts.ts";
import { placeNear } from "./placement.ts";
import { nextIndex } from "./roving.ts";

type Props = {
    view: EditorView | undefined;
    editorState: EditorState | undefined;
    /** What the commands can insert now. */
    inserts: readonly Insert[];
};

let { view, editorState, inserts }: Props = $props();

const id = $props.id();
const listId = `${id}-list`;
/** The distance from the cursor, and the least left to the viewport's edge. */
const GAP = 8;

let list = $state<HTMLElement>();
let width = $state(0);
let height = $state(0);
// The arrow keys' row for one query, so another query starts at the first.
let chosen = $state({ query: "", index: 0 });
// Counts scrolls and resizes, which move the cursor on screen.
let scrolled = $state(0);

const match = $derived.by(() => {
    const found = editorState && suggestionAt(editorState);

    return found?.kind === "command" ? found : undefined;
});
const results = $derived(match === undefined ? [] : filterInserts(inserts, match.query));
const open = $derived(results.length > 0);
const active = $derived(
    match?.query === chosen.query ? Math.min(chosen.index, results.length - 1) : 0,
);
const announcement = $derived(
    open ? `${results.length} ${results.length === 1 ? "command" : "commands"}` : "",
);

// The size is 0 until the list is shown, so the position is made again once it is measured.
// The fade in hides that first jump.
const position = $derived.by(() => {
    void scrolled;
    if (!open || view === undefined || match === undefined) return undefined;

    return placeNear(
        view.coordsAtPos(match.to),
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

// The typed `/` and name go first, so the block is made in the empty line they were in.
const run = (insert: Insert): void => {
    const current = view && suggestionAt(view.state);
    if (view === undefined || current?.kind !== "command") return;

    if (insert.command !== undefined) {
        afterDeleting(current.from, current.to, insert.command)(view.state, view.dispatch);

        return;
    }

    view.dispatch(view.state.tr.delete(current.from, current.to));
    insert.run();
};

/** Takes the keys that move through or pick a command. Returns whether it took the key. */
export const handleKey = (event: SuggestionKeyEvent): boolean => {
    if (!open || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;

    const next = nextIndex(active, results.length, event.key, "vertical");

    if (next !== undefined && event.key.startsWith("Arrow") && match !== undefined) {
        chosen = { query: match.query, index: next };
    } else if (event.key === "Enter" || event.key === "Tab") run(results[active]);
    else return false;

    return true;
};
</script>

<svelte:window onscroll={() => scrolled++} onresize={() => scrolled++} />

<span class="visually-hidden" role="status">{announcement}</span>
<!-- The editor keeps focus, so the list is never focused. -->
<!-- svelte-ignore a11y_interactive_supports_focus -->
<div
    bind:this={list}
    bind:clientWidth={width}
    bind:clientHeight={height}
    id={listId}
    class="command-list"
    role="listbox"
    aria-label="Commands"
    popover="manual"
    style:left={position && `${position.left}px`}
    style:top={position && `${position.top}px`}
    onmousedown={(event) => event.preventDefault()}
>
    {#each results as insert, index (insert.id)}
        {@const Icon = insertIcons[insert.id]}
        <!-- The editor keeps focus and takes the keys, as it names the active row. -->
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus -->
        <div
            id="{id}-option-{index}"
            class="command-list__option"
            role="option"
            aria-selected={index === active}
            onclick={() => run(insert)}
        >
            <Icon size={20} aria-hidden="true" />
            {insert.label}
        </div>
    {/each}
</div>

<style>
@layer components {
    .command-list {
        --list-width: min(16rem, calc(100vw - 2 * var(--space-4)));

        position: fixed;
        inset: auto;
        box-sizing: border-box;
        width: var(--list-width);
        max-height: 16rem;
        margin: 0;
        padding: var(--space-1);
        overflow-y: auto;
        border: 1px solid var(--border);
        border-radius: var(--radius-lg);
        background: var(--surface);
        color: var(--text);
        box-shadow: var(--shadow-pop);
        overscroll-behavior: contain;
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

    .command-list__option {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        min-height: var(--size-target);
        padding: 0 var(--space-3);
        border-radius: var(--radius-md);
        cursor: pointer;

        &[aria-selected="true"] {
            background: var(--soft);
        }
    }

    .command-list__option :global(svg) {
        flex: none;
        color: var(--muted);
    }
}
</style>
