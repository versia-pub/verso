<script lang="ts">
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { untrack } from "svelte";
import { acceptSuggestion, suggestionAt, type SuggestionKeyEvent } from "./editor/suggest.ts";
import EditorPopup from "./editor-popup.svelte";
import { hasModifier } from "../../ui/modifiers.ts";
import { nextIndex } from "../../ui/roving.ts";
import { type Found, keyOf, suggestionsFor } from "./suggestion-results.ts";
import SuggestionRow from "./suggestion-row.svelte";
import type { Emoji } from "../emoji/emoji-catalog.ts";
import type { Suggestion, Suggestions } from "./suggestions.ts";

type Props = {
    view: EditorView | undefined;
    editorState: EditorState | undefined;
    /** Finds what to suggest. Nothing is suggested without it. */
    suggestions: Suggestions | undefined;
    /** Called with an emoji once it is accepted. */
    onEmoji?: (emoji: Emoji) => void;
};

let { view, editorState, suggestions, onEmoji }: Props = $props();

let found = $state.raw<Found>();
let active = $state(0);

const match = $derived(editorState && suggestionAt(editorState));
// Strings, so what is typed after the same trigger doesn't search again when only the cursor moves.
const kind = $derived(match?.kind === "command" ? undefined : match?.kind);
const query = $derived(match?.query);
const from = $derived(match?.from);
// Results of an earlier match are not taken while the next search runs.
const results = $derived(suggestionsFor(found, match));
const open = $derived(results.length > 0);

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

const accept = (suggestion: Suggestion): void => {
    const current = untrack(() => match);
    if (view === undefined || current === undefined) return;

    acceptSuggestion(current, suggestion.text)(view.state, view.dispatch);
    if (suggestion.kind === "emoji") onEmoji?.(suggestion);
};

/** Takes the keys that move through or pick a suggestion. Returns whether it took the key. */
export const handleKey = (event: SuggestionKeyEvent): boolean => {
    if (!open || hasModifier(event)) return false;

    const next = nextIndex(active, results.length, event.key, "vertical");

    if (next !== undefined && event.key.startsWith("Arrow")) active = next;
    else if (event.key === "Enter" || event.key === "Tab") accept(results[active]);
    else return false;

    return true;
};
</script>

<EditorPopup
    {view}
    to={match?.to}
    items={results}
    itemKey={keyOf}
    {active}
    label="Suggestions"
    noun="suggestion"
    width="20rem"
    onpick={(index) => accept(results[index])}
>
    {#snippet option(suggestion)}
        <SuggestionRow {suggestion} />
    {/snippet}
</EditorPopup>
