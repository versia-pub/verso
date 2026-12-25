<script lang="ts">
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { afterDeleting } from "./editor/commands.ts";
import { suggestionAt, type SuggestionKeyEvent } from "./editor/suggest.ts";
import EditorPopup from "./editor-popup.svelte";
import { insertIcons } from "./insert-icons.ts";
import { filterInserts, type Insert } from "./inserts.ts";
import { hasModifier } from "../../ui/modifiers.ts";
import { nextIndex } from "../../ui/roving.ts";

type Props = {
    view: EditorView | undefined;
    editorState: EditorState | undefined;
    /** What the commands can insert now. */
    inserts: readonly Insert[];
};

let { view, editorState, inserts }: Props = $props();

// The arrow keys' row for one query, so another query starts at the first.
let chosen = $state({ query: "", index: 0 });

const match = $derived.by(() => {
    const found = editorState && suggestionAt(editorState);

    return found?.kind === "command" ? found : undefined;
});
const results = $derived(match === undefined ? [] : filterInserts(inserts, match.query));
const open = $derived(results.length > 0);
const active = $derived(
    match?.query === chosen.query ? Math.min(chosen.index, results.length - 1) : 0,
);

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
    if (!open || hasModifier(event)) return false;

    const next = nextIndex(active, results.length, event.key, "vertical");

    if (next !== undefined && event.key.startsWith("Arrow") && match !== undefined) {
        chosen = { query: match.query, index: next };
    } else if (event.key === "Enter" || event.key === "Tab") run(results[active]);
    else return false;

    return true;
};
</script>

<EditorPopup
    {view}
    to={match?.to}
    items={results}
    itemKey={(insert) => insert.id}
    {active}
    label="Commands"
    noun="command"
    width="16rem"
    onpick={(index) => run(results[index])}
>
    {#snippet option(insert)}
        {@const Icon = insertIcons[insert.id]}
        <span class="command-list__row">
            <Icon size={20} aria-hidden="true" />
            {insert.label}
        </span>
    {/snippet}
</EditorPopup>

<style>
@layer components {
    .command-list__row {
        display: flex;
        align-items: center;
        gap: var(--space-3);
    }

    .command-list__row :global(svg) {
        flex: none;
        color: var(--muted);
    }
}
</style>
