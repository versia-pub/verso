<script lang="ts">
import Plus from "@lucide/svelte/icons/plus";
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { Menu, MenuContent, MenuItem } from "../../ui/menu/mod.ts";
import { emptyParagraphAt } from "./editor/commands.ts";
import { insertIcons } from "./insert-icons.ts";
import type { Insert } from "./inserts.ts";

type Props = {
    view: EditorView | undefined;
    editorState: EditorState | undefined;
    /** What can be inserted now. */
    inserts: readonly Insert[];
};

let { view, editorState, inserts }: Props = $props();

// Counts the editor's resizes, from its first layout, a font loading or rewrapped text above the button.
let resized = $state(0);

$effect(() => {
    if (view === undefined) return;

    const observer = new ResizeObserver(() => resized++);
    observer.observe(view.dom);

    return () => observer.disconnect();
});

const line = $derived(editorState && emptyParagraphAt(editorState));
const shown = $derived(line !== undefined && inserts.length > 0);

// The middle of the empty line, from the top of the editor's text, which the button sits beside.
const middle = $derived.by(() => {
    void resized;
    if (!shown || view === undefined || line === undefined) return undefined;

    const paragraph = view.nodeDOM(line);
    if (!(paragraph instanceof HTMLElement)) return undefined;

    const { top, height } = paragraph.getBoundingClientRect();

    return top - view.dom.getBoundingClientRect().top + height / 2;
});

// Before the menu closes, so the editor has focus again when it does.
const pick = (insert: Insert): void => {
    view?.focus();
    insert.run();
};

// Keeps the cursor: a click on the button must not move focus out of the editor.
const keepFocus = (event: MouseEvent): void => event.preventDefault();
</script>

{#if middle !== undefined}
    <div class="insert-button" style:top="{middle}px">
    <Menu>
            {#snippet children(trigger)}
                <button
                    {...trigger}
                    type="button"
                    class="insert-button__button"
                    aria-label="Insert a block: heading, list, quote, code, poll or media"
                    onmousedown={keepFocus}
                >
                    <Plus aria-hidden="true" />
                </button>
                <MenuContent
                    placement="below"
                    aria-label="Insert a block"
                    style="--popover-width: 15rem"
                    onkeydown={(event) => {
                        // The menu has just focused the button, but the cursor belongs in the editor.
                        if (event.key === "Escape") view?.focus();
                    }}
                >
                    {#each inserts as insert (insert.id)}
                        {@const Icon = insertIcons[insert.id]}
                        <MenuItem onclickcapture={() => pick(insert)}>
                            <Icon size={20} aria-hidden="true" />
                            {insert.label}
                        </MenuItem>
                    {/each}
                </MenuContent>
            {/snippet}
        </Menu>
</div>
{/if}

<style>
@layer components {
    .insert-button {
        --insert-size: var(--composer-inserter);
        --insert-icon: 16px;
        --insert-hover: color-mix(in srgb, var(--text) 8%, var(--soft));

        position: absolute;
        /* In the body's gutter, a gap from the text. */
        inset-inline-start: calc(-1 * (var(--insert-size) + var(--space-2)));
        translate: 0 -50%;
        opacity: 0;
        visibility: hidden;
        transition:
            opacity var(--duration-base) var(--ease-out),
            visibility var(--duration-base) var(--ease-out);
    }

    /* Shown by CSS, not state: a button that state removes while focus moves to it loses that focus. */
    :global(:has(.ProseMirror-focused)) > .insert-button,
    .insert-button:focus-within,
    .insert-button:has(:global(:popover-open)) {
        opacity: 1;
        visibility: visible;
    }

    .insert-button__button {
        display: grid;
        place-items: center;
        width: var(--insert-size);
        height: var(--insert-size);
        border-radius: 50%;
        background: var(--soft);
        color: var(--muted);
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:active {
            scale: var(--scale-press);
        }
    }

    .insert-button__button :global(svg) {
        width: var(--insert-icon);
        height: var(--insert-icon);
    }

    .insert-button__button:focus-visible {
        background: var(--insert-hover);
        color: var(--text);
    }

    /* Phones have no gutter wide enough for a 44px target, so it sits at the line's end. */
    @media (width < 43.75em) {
        .insert-button {
            --insert-size: var(--size-target);
            --insert-icon: 18px;

            inset-inline: auto 0;
        }

        .insert-button__button {
            border-radius: var(--radius-sm);
            background: transparent;
        }
    }

    @media (hover: hover) {
        .insert-button__button:hover {
            background: var(--insert-hover);
            color: var(--text);
        }
    }
}
</style>
