<script lang="ts">
import { PHONE, sheetDrag } from "../../ui/sheet-drag.ts";
import SheetHandle from "../../ui/sheet-handle.svelte";
import type { ComposerState } from "./composer-state.svelte.ts";
import type { Emoji } from "./emoji-catalog.ts";
import EmojiGrid from "./emoji-grid.svelte";
import EmojiJumpBar from "./emoji-jump-bar.svelte";
import EmojiMessage from "./emoji-message.svelte";
import EmojiPreview from "./emoji-preview.svelte";
import EmojiSearch from "./emoji-search.svelte";
import { pickedEmoji } from "./emoji-pick.ts";
import { movesGrid } from "./picker-nav.ts";
import { PickerState } from "./picker-state.svelte.ts";

type Props = {
    composer: ComposerState;
    /** The `popovertarget` of the button that opens it. */
    id: string;
    /** The `anchor-name` of the visible button that opens it. */
    anchor: string;
    /** Whether it is open. */
    open?: boolean;
    /** Called with the emoji picked, to put in the post. */
    onPick: (emoji: Emoji) => void;
};

let { composer, id, anchor, open = $bindable(false), onPick }: Props = $props();

const picker = new PickerState(() => composer.emoji);
const gridId = $derived(`${id}-grid`);

let panel = $state<HTMLElement>();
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
    else panel?.focus();
};

/** Opens it, for a control that isn't its `popovertarget`. */
export const show = (): void => panel?.showPopover();

const onToggle = (event: ToggleEvent): void => {
    open = event.newState === "open";
    if (!open) return;

    section = undefined;
    toTop = true;
    picker.open();
    focusEntry();
};

const pick = (emoji: Emoji, keepOpen: boolean): void => {
    onPick(pickedEmoji(emoji, composer.emoji.tone));

    if (keepOpen) field?.focus();
    else panel?.hidePopover();
};

const onKeyDown = (event: KeyboardEvent & { currentTarget: HTMLInputElement }): void => {
    if (event.isComposing) return;

    // A search field clears on Escape and keeps the picker open, which would take two presses.
    if (event.key === "Escape") {
        event.preventDefault();
        panel?.hidePopover();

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

<div
    bind:this={panel}
    {id}
    class="emoji-picker"
    popover="auto"
    role="dialog"
    aria-label="Emoji"
    tabindex="-1"
    style:position-anchor={anchor}
    ontoggle={onToggle}
    {@attach sheetDrag({
        sheet: () => panel,
        isSheet: () => matchMedia(PHONE).matches,
        close: () => panel?.hidePopover(),
    })}
>
    <SheetHandle />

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
            tone={composer.emoji.tone}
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
        tone={composer.emoji.tone}
        onTone={(tone) => composer.emoji.setTone(tone)}
    />
</div>

<style>
@layer components {
    .emoji-picker {
        --emoji-picker-width: min(22rem, calc(100vw - 2 * var(--space-4)));
        --emoji-picker-duration: var(--duration-base);
        /* Where text and emoji start, and where filled boxes do. */
        --emoji-inset: var(--space-3);
        --emoji-box-inset: var(--space-2);

        position: fixed;
        inset: auto;
        /* Above the button, up to 22.5rem tall; below it only where less than 14rem fits above. */
        position-area: top span-right;
        width: var(--emoji-picker-width);
        height: min(22.5rem, 60dvh, calc(100% - 2 * var(--space-2)));
        min-height: 14rem;
        margin: var(--space-2) 0;
        padding: 0;
        overflow: hidden;
        border: 1px solid var(--border);
        border-radius: var(--radius-xl);
        background: var(--surface);
        color: var(--text);
        box-shadow: var(--shadow-pop);
        position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline;
        transition:
            opacity var(--emoji-picker-duration) var(--ease-out),
            translate var(--emoji-picker-duration) var(--ease-out),
            display var(--emoji-picker-duration) allow-discrete,
            overlay var(--emoji-picker-duration) allow-discrete;

        &:popover-open {
            display: flex;
            flex-direction: column;
        }

        &:not(:popover-open) {
            --emoji-picker-duration: var(--duration-exit);

            opacity: 0;

            @media (prefers-reduced-motion: no-preference) {
                translate: 0 var(--space-2);
            }
        }

        @starting-style {
            &:popover-open {
                opacity: 0;

                @media (prefers-reduced-motion: no-preference) {
                    translate: 0 var(--space-2);
                }
            }
        }

        /* The panel is focused as a whole where the field isn't, and isn't a control. */
        &:focus {
            outline: none;
        }
    }

    /* Without anchor positioning: at the bottom of the page, centred. */
    @supports not (anchor-name: --x) {
        .emoji-picker {
            inset: auto 0 var(--space-4);
            margin: 0 auto;
        }
    }

    /* On a phone it is a sheet over the bottom half, with the editor still in view. */
    @media (width < 43.75em) {
        .emoji-picker {
            --emoji-inset: var(--space-4);
            --emoji-box-inset: var(--space-4);

            inset: auto 0 0;
            position-area: none;
            width: auto;
            /* Half the page, or enough for a few rows of emoji in a short window. */
            height: max(50dvh, min(17rem, 100dvh - var(--space-6)));
            min-height: 0;
            margin: 0;
            padding-block-end: env(safe-area-inset-bottom);
            border-width: 1px 0 0;
            border-radius: var(--radius-xl) var(--radius-xl) 0 0;
            position-try-fallbacks: none;

            &:not(:popover-open) {
                @media (prefers-reduced-motion: no-preference) {
                    translate: 0 var(--space-6);
                }
            }

            @starting-style {
                &:popover-open {
                    @media (prefers-reduced-motion: no-preference) {
                        translate: 0 var(--space-6);
                    }
                }
            }
        }
    }

    .emoji-picker__area {
        position: relative;
        flex: 1;
        min-block-size: 0;
    }
}
</style>
