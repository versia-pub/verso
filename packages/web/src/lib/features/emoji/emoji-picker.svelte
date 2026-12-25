<script lang="ts">
import { untrack } from "svelte";
import type { Emoji } from "./emoji-catalog.ts";
import EmojiGrid from "./emoji-grid.svelte";
import EmojiJumpBar from "./emoji-jump-bar.svelte";
import EmojiMessage from "./emoji-message.svelte";
import EmojiPreview from "./emoji-preview.svelte";
import EmojiSearch from "./emoji-search.svelte";
import { pickedEmoji } from "./emoji-pick.ts";
import type { EmojiState } from "./emoji-state.svelte.ts";
import { movesGrid } from "./picker-nav.ts";
import { PickerState } from "./picker-state.svelte.ts";

type Props = {
    emoji: EmojiState;
    /** The panel's id, which the grid's starts with. */
    id: string;
    /** Whether the panel is open. */
    open: boolean;
    /** Called with the emoji picked. */
    onPick: (emoji: Emoji) => void;
    /** Called to close the panel. */
    onClose: () => void;
    /** Called to focus the panel. */
    focusPanel: () => void;
};

let { emoji, id, open, onPick, onClose, focusPanel }: Props = $props();

const picker = new PickerState(() => emoji);
const gridId = $derived(`${id}-grid`);

let field = $state<HTMLInputElement>();
let grid = $state<ReturnType<typeof EmojiGrid>>();
let activeId = $state<string>();
let section = $state<string>();
let toTop = $state(false);

const current = $derived(section ?? picker.sections[0]?.id);

// The list has no rows while the popover is closed, so it scrolls to the top once they exist.
$effect(() => {
    if (!toTop || picker.rows.items.length === 0) return;

    toTop = false;
    grid?.scrollTo(0);
});

// A touch keyboard would cover the sheet, so there the panel takes focus and not the field.
const focusEntry = (): void => {
    if (matchMedia("(any-pointer: fine)").matches) field?.focus();
    else focusPanel();
};

// Also runs on mount, for contents that load after the panel has opened.
$effect(() => {
    if (!open) return;

    untrack(() => {
        section = undefined;
        toTop = true;
        picker.open();
        focusEntry();
    });
});

const pick = (picked: Emoji, keepOpen: boolean): void => {
    onPick(pickedEmoji(picked, emoji.tone));

    if (keepOpen) field?.focus();
    else onClose();
};

const onKeyDown = (event: KeyboardEvent & { currentTarget: HTMLInputElement }): void => {
    if (event.isComposing) return;

    // A search field clears on Escape and keeps the picker open, which would take two presses.
    if (event.key === "Escape") {
        event.preventDefault();
        onClose();

        return;
    }

    if (event.key === "Enter") {
        if (picker.cell === undefined) return;

        event.preventDefault();
        pick(picker.cell.emoji, event.shiftKey);

        return;
    }

    if (!movesGrid(event.key, event.currentTarget)) return;

    event.preventDefault();
    const index = picker.move(event.key);
    if (index !== undefined) grid?.reveal(index);
};

const jump = (sectionId: string): void => {
    const index = picker.rows.headings.get(sectionId);
    if (index !== undefined) grid?.scrollTo(index);
};
</script>

<EmojiSearch
    bind:field
    value={picker.query}
    controls={gridId}
    {activeId}
    onInput={(text) => {
        picker.search(text);
        if (!picker.searching) section = undefined;
        grid?.scrollTo(0);
    }}
    {onKeyDown}
/>

<span class="visually-hidden" role="status">
    {picker.status}
</span>

{#if !picker.searching}
    <EmojiJumpBar sections={picker.sections} {current} onJump={jump} />
{/if}

<div class="emoji-picker__area">
    <EmojiGrid
        bind:this={grid}
        bind:columns={picker.columns}
        bind:activeId
        id={gridId}
        rows={picker.rows}
        tone={emoji.tone}
        active={picker.cell}
        onPick={pick}
        onPoint={(index, col) => picker.point(index, col)}
        onSection={(id) => (section = id)}
    />

    <EmojiMessage
        {picker}
        onRetry={() => {
            picker.retry();
            // The button is gone once it loads.
            focusEntry();
        }}
    />
</div>

<EmojiPreview
    emoji={picker.cell?.emoji}
    tone={emoji.tone}
    onTone={(tone) => emoji.setTone(tone)}
/>

<style>
@layer components {
    .emoji-picker__area {
        position: relative;
        flex: 1;
        min-block-size: 0;
    }
}
</style>
