<script lang="ts">
import type { Attachment } from "svelte/attachments";
import { VList, type VListHandle } from "virtua/svelte";
import type { Emoji } from "./emoji-catalog.ts";
import { cellId, sectionAt } from "./picker-nav.ts";
import type { ActiveCell } from "./picker-state.svelte.ts";
import type { PickerItem, PickerRows } from "./picker-rows.ts";
import { emojiChar } from "./picker-view.ts";
import type { SkinTone } from "./skin-tone.ts";

type Props = {
    /** The id of the grid, which the ids of its cells start with. */
    id: string;
    rows: PickerRows;
    /** How many emoji fit in a row, from the grid's width. */
    columns: number;
    tone: SkinTone;
    /** The cell with the cursor. */
    active: ActiveCell | undefined;
    /** The id of the active cell while it is on the page, which the list drops when it scrolls away. */
    activeId?: string;
    /** Called with whether Shift was held, which keeps the picker open. */
    onPick: (emoji: Emoji, keepOpen: boolean) => void;
    /** Called when the pointer moves over the cell at `col` of the row at item `index`. */
    onPoint: (index: number, col: number) => void;
    /** Called with the section at the top of the list as it scrolls. */
    onSection: (id: string | undefined) => void;
};

let {
    id,
    rows,
    columns = $bindable(0),
    tone,
    active,
    activeId = $bindable(),
    onPick,
    onPoint,
    onSection,
}: Props = $props();

let list = $state<VListHandle>();

/** Scrolls so the item at `index` is in view, which mounts its row. */
export const reveal = (index: number): void => list?.scrollToIndex(index, { align: "nearest" });

/** Scrolls so the item at `index` is the first in view. */
export const scrollTo = (index: number): void => list?.scrollToIndex(index, { align: "start" });

// The row's cells are as wide as `--emoji-cell` allows, so the columns come from the list's width.
const measure: Attachment<HTMLElement> = (list) => {
    const observer = new ResizeObserver(([entry]) => {
        const width = entry.contentBoxSize[0].inlineSize;
        // A closed popover is `display: none` and measures nothing, so the columns stay as they were.
        if (width <= 0) return;

        const cell = Number.parseFloat(getComputedStyle(list).getPropertyValue("--emoji-cell"));
        columns = Math.floor(width / cell);
    });
    observer.observe(list);

    return () => observer.disconnect();
};

const onscroll = (offset: number): void => {
    if (list === undefined || rows.items.length === 0) return;

    // The last section may be too short to reach the top.
    const end = offset + list.getViewportSize() >= list.getScrollSize() - 1;
    onSection(sectionAt(rows.items, end ? rows.items.length - 1 : list.findItemIndex(offset)));
};

const reveals: Attachment<HTMLElement> = (cell) => {
    activeId = cell.id;

    return () => {
        if (activeId === cell.id) activeId = undefined;
    };
};

const keyOf = (item: PickerItem): string =>
    item.kind === "heading" ? `heading:${item.id}` : item.key;
</script>

<VList
    {id}
    role="grid"
    aria-label="Emoji"
    aria-rowcount={rows.items.length}
    tabindex={-1}
    class="emoji-grid"
    data={rows.items}
    getKey={(item) => keyOf(item)}
    {onscroll}
    {@attach measure}
    onmousedown={(event) => event.preventDefault()}
    bind:this={list}
>
    {#snippet children(item, index)}
        {#if item.kind === "heading"}
            <div role="row" aria-rowindex={index + 1}>
                <div role="columnheader" class="emoji-grid__heading group-label">{item.label}</div>
            </div>
        {:else}
            <div
                role="row"
                aria-rowindex={index + 1}
                class="emoji-grid__row"
                style:--columns={columns}
            >
                {#each item.emoji as emoji, col (col)}
                    {@const current = active?.key === item.key && active.col === col}
                    <button
                        type="button"
                        role="gridcell"
                        tabindex="-1"
                        id={cellId(id, item.key, col)}
                        class="emoji-grid__cell"
                        class:emoji-grid__cell--active={current}
                        aria-label={emoji.label}
                        aria-selected={current ? "true" : undefined}
                        onclick={(event) => onPick(emoji, event.shiftKey)}
                        onpointermove={(event) => {
                            if (event.pointerType === "mouse") onPoint(index, col);
                        }}
                        {@attach current ? reveals : undefined}
                    >
                        {#if emoji.url !== undefined}
                            <img
                                class="emoji-grid__image"
                                src={emoji.url}
                                alt=""
                                loading="lazy"
                                decoding="async"
                            />
                        {:else}
                            <span class="emoji-grid__char" aria-hidden="true">
                                {emojiChar(emoji, tone)}
                            </span>
                        {/if}
                    </button>
                {/each}
            </div>
        {/if}
    {/snippet}
</VList>

<style>
/* Registered so `measure` reads pixels, whatever unit the size is written in. */
@property --emoji-cell {
    syntax: "<length>";
    inherits: true;
    initial-value: 40px;
}

@layer components {
    :global(.emoji-grid) {
        --emoji-cell: 40px;
        --emoji-picture: 28px;
        /* How far an emoji sits inside its cell. A Unicode one is drawn about as wide as a picture. */
        --emoji-cell-inset: calc((var(--emoji-cell) - var(--emoji-picture)) / 2);

        padding-inline: calc(var(--emoji-inset) - var(--emoji-cell-inset));
        overscroll-behavior: contain;
        scrollbar-gutter: stable;
        scrollbar-width: thin;

        @media (pointer: coarse) {
            --emoji-cell: var(--size-touch);
        }
    }

    .emoji-grid__heading {
        display: flex;
        align-items: end;
        block-size: 2rem;
        padding: 0 var(--emoji-cell-inset) var(--space-1);
    }

    .emoji-grid__row {
        display: grid;
        grid-template-columns: repeat(var(--columns), minmax(0, 1fr));
    }

    .emoji-grid__cell {
        display: grid;
        place-items: center;
        block-size: var(--emoji-cell);
        border-radius: var(--radius-md);

        &.emoji-grid__cell--active {
            background: var(--soft);

            /* Forced colors drop the background, so the outline shows the cell there. */
            @media (forced-colors: active) {
                outline: var(--line-strong) solid Highlight;
            }
        }

        &:active {
            background: var(--press);
        }
    }

    .emoji-grid__image {
        inline-size: var(--emoji-picture);
        block-size: var(--emoji-picture);
        object-fit: contain;
    }
}
</style>
