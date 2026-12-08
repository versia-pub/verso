<script lang="ts">
import Plus from "@lucide/svelte/icons/plus";
import type { EditorState } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import PopoverMenu from "../../ui/popover-menu.svelte";
import { emptyParagraphAt } from "./editor/commands.ts";
import { insertIcons } from "./insert-icons.ts";
import type { Insert } from "./inserts.ts";
import { nextIndex } from "./roving.ts";

type Props = {
    view: EditorView | undefined;
    editorState: EditorState | undefined;
    /** What can be inserted now. */
    inserts: readonly Insert[];
};

let { view, editorState, inserts }: Props = $props();

const id = $props.id();
const menuId = `${id}-menu`;
const anchor = `--insert-${id.replaceAll(/[^a-z0-9]/gi, "")}`;

// Counts the editor's resizes, from its first layout, a font loading or rewrapped text above the button.
let resized = $state(0);

$effect(() => {
    if (view === undefined) return;

    const observer = new ResizeObserver(() => resized++);
    observer.observe(view.dom);

    return () => observer.disconnect();
});
// Focus in the open menu, which is in the top layer, doesn't make the button `:focus-within`.
let open = $state(false);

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

const items = (menu: HTMLElement): HTMLElement[] => [
    ...menu.querySelectorAll<HTMLElement>("[role=menuitem]"),
];

const onKeyDown = (event: KeyboardEvent & { currentTarget: HTMLElement }): void => {
    const menu = event.currentTarget;
    const buttons = items(menu);
    const index = buttons.indexOf(document.activeElement as HTMLElement);
    const next = nextIndex(index, buttons.length, event.key, "vertical");

    if (event.key === "Tab") {
        menu.hidePopover();
    } else if (next !== undefined) {
        event.preventDefault();
        buttons[next].focus();
    }
};

// Before the menu closes, so the editor has focus again when it does.
const pick = (insert: Insert): void => {
    view?.focus();
    insert.run();
};

// Keeps the cursor: a click on the button must not move focus out of the editor.
const keepFocus = (event: MouseEvent): void => event.preventDefault();
</script>

{#if middle !== undefined}
    <div
    class="insert-button"
    class:insert-button--open={open}
    style:top="{middle}px"
>
    <button
        type="button"
        class="insert-button__button"
        popovertarget={menuId}
        aria-haspopup="menu"
        aria-label="Insert a block: heading, list, quote, code, poll or media"
        style:anchor-name={anchor}
        onmousedown={keepFocus}
    >
        <Plus aria-hidden="true" />
    </button>
    <PopoverMenu
        id={menuId}
        {anchor}
        placement="below"
        role="menu"
        aria-label="Insert a block"
        style="--popover-width: 15rem"
        onkeydown={onKeyDown}
        onbeforetoggle={(event) => (open = event.newState === "open")}
        ontoggle={(event) => {
                if (event.newState === "open") items(event.currentTarget)[0]?.focus();
            }}
    >
            {#each inserts as insert, index (insert.id)}
                {@const Icon = insertIcons[insert.id]}
                <button
                    type="button"
                    class="insert-button__item"
                    role="menuitem"
                    tabindex={index === 0 ? 0 : -1}
                    onclickcapture={() => pick(insert)}
                >
                    <Icon size={20} aria-hidden="true" />
                    {insert.label}
                </button>
            {/each}
        </PopoverMenu>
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
    .insert-button--open {
        opacity: 1;
        visibility: visible;
    }

    .insert-button__button {
        display: grid;
        place-items: center;
        width: var(--insert-size);
        height: var(--insert-size);
        padding: 0;
        border: 0;
        border-radius: 50%;
        background: var(--soft);
        color: var(--muted);
        cursor: pointer;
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

    .insert-button__item {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        width: 100%;
        min-height: var(--size-target);
        padding: 0 var(--space-3);
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--text);
        font: inherit;
        text-align: start;
        cursor: pointer;
        transition: background-color var(--duration-fast) var(--ease-out);

        & + & {
            margin-block-start: var(--space-1);
        }
    }

    .insert-button__item :global(svg) {
        flex: none;
        color: var(--muted);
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

        .insert-button__item:hover {
            background: var(--soft);
        }
    }
}
</style>
