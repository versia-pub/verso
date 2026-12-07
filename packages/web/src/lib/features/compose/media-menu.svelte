<script lang="ts">
import Captions from "@lucide/svelte/icons/captions";
import Crosshair from "@lucide/svelte/icons/crosshair";
import Eye from "@lucide/svelte/icons/eye";
import Trash2 from "@lucide/svelte/icons/trash-2";
import PopoverMenu from "../../ui/popover-menu.svelte";
import type { MediaDialogKind } from "./media-labels.ts";
import { nextIndex } from "./roving.ts";

type Props = {
    /** The id of the menu, which its tile opens. */
    id: string;
    /** The `anchor-name` of that tile's button. */
    anchor: string;
    /** Names the media it is for, like "Image 2". */
    label: string;
    /** Whether the media has a description. */
    described: boolean;
    /** Whether the media shows a preview image, which the focus point and the preview need. */
    previewable: boolean;
    onChoose: (action: MediaDialogKind | "remove") => void;
    /** Puts focus back on the tile's button, which the menu leaves for the next tab stop. */
    returnFocus: () => void;
    /** Called when the menu opens or closes. */
    onToggle: (open: boolean) => void;
};

let { id, anchor, label, described, previewable, onChoose, returnFocus, onToggle }: Props =
    $props();

const items = (menu: HTMLElement): HTMLElement[] => [
    ...menu.querySelectorAll<HTMLElement>("[role=menuitem]"),
];

const onKeyDown = (event: KeyboardEvent & { currentTarget: HTMLElement }): void => {
    const menu = event.currentTarget;
    const buttons = items(menu);
    const next = nextIndex(
        buttons.indexOf(document.activeElement as HTMLElement),
        buttons.length,
        event.key,
        "vertical",
    );

    if (event.key === "Tab" || event.key === "Escape") {
        // Safari doesn't focus a clicked button, so it can't be trusted to restore focus to it.
        returnFocus();
        if (event.key === "Tab") menu.hidePopover();
    } else if (next !== undefined) {
        event.preventDefault();
        buttons[next].focus();
    }
};
</script>

{#snippet item(action: MediaDialogKind | "remove", text: string, first = false)}
    <button
    type="button"
    class="media-menu__item"
    class:media-menu__item--danger={action === "remove"}
    role="menuitem"
    tabindex={first ? 0 : -1}
    onclick={() => onChoose(action)}
>
        {#if action === "description"}
            <Captions size={20} aria-hidden="true" />
        {:else if action === "focus"}
            <Crosshair size={20} aria-hidden="true" />
        {:else if action === "preview"}
            <Eye size={20} aria-hidden="true" />
        {:else}
            <Trash2 size={20} aria-hidden="true" />
        {/if}
        {text}
    </button>
{/snippet}

<PopoverMenu
    {id}
    {anchor}
    placement="below"
    sheet
    role="menu"
    aria-label={label}
    style="--popover-width: 14rem"
    data-no-drag
    onkeydown={onKeyDown}
    ontoggle={(event) => {
        const open = event.newState === "open";
        onToggle(open);
        if (open) items(event.currentTarget)[0]?.focus();
    }}
>
    {@render item("description", described ? "Edit description" : "Add description", true)}
    {#if previewable}
        {@render item("focus", "Set focus point")}
        {@render item("preview", "Preview")}
    {/if}
    <hr class="media-menu__rule" />
    {@render item("remove", "Remove")}
</PopoverMenu>

<style>
@layer components {
    .media-menu__item {
        display: flex;
        align-items: center;
        gap: var(--space-3);
        width: 100%;
        min-height: var(--size-target);
        padding: var(--space-2) var(--space-3);
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        color: var(--text);
        font-weight: 600;
        text-align: start;
        cursor: pointer;
        transition: background-color var(--duration-fast) var(--ease-out);

        & :global(svg) {
            flex: none;
        }

        &.media-menu__item--danger {
            color: var(--danger);
        }
    }

    .media-menu__rule {
        margin: var(--space-1) var(--space-3);
        border: 0;
        border-block-start: 1px solid var(--border);
    }

    @media (hover: hover) {
        .media-menu__item:hover {
            background: var(--soft);
        }
    }
}
</style>
