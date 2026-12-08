<script lang="ts">
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { untrack } from "svelte";
import { acceptSuggestion, suggestionAt, type SuggestionKeyEvent } from "./editor/suggest.ts";
import { placeNear } from "./placement.ts";
import { nextIndex } from "./roving.ts";
import { type Found, keyOf, suggestionsFor } from "./suggestion-results.ts";
import SuggestionRow from "./suggestion-row.svelte";
import type { EmojiSuggestion, Suggestion, Suggestions } from "./suggestions.ts";

type Props = {
    view: EditorView | undefined;
    editorState: EditorState | undefined;
    /** Finds what to suggest. Nothing is suggested without it. */
    suggestions: Suggestions | undefined;
    /** Called with an emoji once it is accepted. */
    onEmoji?: (emoji: EmojiSuggestion) => void;
};

let { view, editorState, suggestions, onEmoji }: Props = $props();

const id = $props.id();
const listId = `${id}-list`;
/** The distance from the cursor, and the least left to the viewport's edge. */
const GAP = 8;

let list = $state<HTMLElement>();
let width = $state(0);
let height = $state(0);
let found = $state.raw<Found>();
let active = $state(0);
// Counts scrolls and resizes, which move the cursor on screen.
let moved = $state(0);

const match = $derived(editorState && suggestionAt(editorState));
// Strings, so what is typed after the same trigger doesn't search again when only the cursor moves.
const kind = $derived(match?.kind === "command" ? undefined : match?.kind);
const query = $derived(match?.query);
const from = $derived(match?.from);
// Results of an earlier match are not taken while the next search runs.
const results = $derived(suggestionsFor(found, match));
const open = $derived(results.length > 0);
const announcement = $derived(
    open ? `${results.length} ${results.length === 1 ? "suggestion" : "suggestions"}` : "",
);

// The size is 0 until the list is shown, so the position is made again once it is measured.
// The fade in hides that first jump.
const position = $derived.by(() => {
    void moved;
    if (!open || view === undefined || match === undefined) return undefined;

    return placeNear(
        view.coordsAtPos(match.to),
        { width, height },
        { width: innerWidth, height: innerHeight },
        GAP,
        "below",
    );
});

// Searches as the match changes, and drops the search the next one replaces.
$effect(() => {
    found = undefined;

    if (
        suggestions === undefined || kind === undefined || query === undefined || from === undefined
    ) {
        return;
    }

    const controller = new AbortController();
    suggestions.find({ kind, query }, controller.signal).then(
        (items) => {
            found = { kind, query, from, items };
            active = 0;
        },
        () => {
            // A search that failed or was replaced shows nothing.
        },
    );

    return () => controller.abort();
});

$effect(() => {
    if (list === undefined) return;

    if (position === undefined) {
        if (list.matches(":popover-open")) list.hidePopover();
    } else if (!list.matches(":popover-open")) {
        list.showPopover();
    }
});

// The editor keeps focus, so it names the row that would be taken.
$effect(() => {
    const dom = view?.dom;
    if (dom === undefined) return;

    dom.setAttribute("aria-autocomplete", "list");
    dom.setAttribute("aria-haspopup", "listbox");
    dom.setAttribute("aria-controls", listId);
    if (open) dom.setAttribute("aria-activedescendant", `${id}-option-${active}`);
    else dom.removeAttribute("aria-activedescendant");

    return () => {
        for (
            const name of [
                "aria-autocomplete",
                "aria-haspopup",
                "aria-controls",
                "aria-activedescendant",
            ]
        ) dom.removeAttribute(name);
    };
});

$effect(() => {
    if (open) {
        document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: "nearest" });
    }
});

const accept = (suggestion: Suggestion): void => {
    const current = untrack(() => match);
    if (view === undefined || current === undefined) return;

    acceptSuggestion(current, suggestion.text)(view.state, view.dispatch);
    if (suggestion.kind === "emoji") onEmoji?.(suggestion);
};

/** Takes the keys that move through or pick a suggestion. Returns whether it took the key. */
export const handleKey = (event: SuggestionKeyEvent): boolean => {
    if (!open || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;

    const next = nextIndex(active, results.length, event.key, "vertical");

    if (next !== undefined && event.key.startsWith("Arrow")) active = next;
    else if (event.key === "Enter" || event.key === "Tab") accept(results[active]);
    else return false;

    return true;
};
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
    class="suggestion-list"
    role="listbox"
    aria-label="Suggestions"
    popover="manual"
    style:left={position && `${position.left}px`}
    style:top={position && `${position.top}px`}
    onmousedown={(event) => event.preventDefault()}
>
    {#each results as suggestion, index (keyOf(suggestion))}
        <!-- The editor keeps focus and takes the keys, as it names the active row. -->
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus -->
        <div
            id="{id}-option-{index}"
            class="suggestion-list__option"
            role="option"
            aria-selected={index === active}
            onclick={() => accept(suggestion)}
        >
            <SuggestionRow {suggestion} />
        </div>
    {/each}
</div>

<style>
@layer components {
    .suggestion-list {
        --list-width: min(20rem, calc(100vw - 2 * var(--space-4)));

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

    .suggestion-list__option {
        display: flex;
        align-items: center;
        gap: var(--space-2);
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
