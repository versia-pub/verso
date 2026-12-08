<script lang="ts">
import PopoverMenu from "../../ui/popover-menu.svelte";
import type { PickerEmoji } from "./emoji-catalog.ts";
import { emojiChar, toneHand, toneLabel } from "./picker-view.ts";
import { nextIndex } from "./roving.ts";
import { type SkinTone, skinTones } from "./skin-tone.ts";

type Props = {
    /** The emoji with the cursor, if any. */
    emoji: PickerEmoji | undefined;
    tone: SkinTone;
    /** Called with the tone chosen. */
    onTone: (tone: SkinTone) => void;
};

let { emoji, tone, onTone }: Props = $props();

const id = $props.id();
const menuId = `${id}-tones`;
const anchor = `--tone-${id.replaceAll(/[^a-z0-9]/gi, "")}`;

let open = $state(false);

const items = (menu: HTMLElement): HTMLElement[] => [
    ...menu.querySelectorAll<HTMLElement>("[role=menuitemradio]"),
];

const onKeyDown = (event: KeyboardEvent & { currentTarget: HTMLElement }): void => {
    const menu = event.currentTarget;
    const buttons = items(menu);
    const next = nextIndex(
        buttons.indexOf(document.activeElement as HTMLElement),
        buttons.length,
        event.key,
        "horizontal",
    );

    if (event.key === "Tab") {
        menu.hidePopover();
    } else if (next !== undefined) {
        event.preventDefault();
        buttons[next].focus();
    }
};
</script>

<div class="emoji-preview">
    <div class="emoji-preview__emoji" aria-hidden="true">
        {#if emoji === undefined}
            <span class="emoji-preview__hint">Pick an emoji</span>
        {:else}
            {#if emoji.url !== undefined}
                <img class="emoji-preview__image" src={emoji.url} alt="" decoding="async" />
            {:else}
                <span class="emoji-preview__char">{emojiChar(emoji, tone)}</span>
            {/if}
            <span class="emoji-preview__text" title={emoji.label}>
                {#if emoji.label !== emoji.shortcode}
                    <span class="emoji-preview__label">{emoji.label}</span>
                {/if}
                <span class="emoji-preview__code">:{emoji.shortcode}:</span>
            </span>
        {/if}
    </div>

    <button
        type="button"
        class="emoji-preview__tone"
        popovertarget={menuId}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Skin tone: {toneLabel(tone)}"
        style:anchor-name={anchor}
    >
        <span aria-hidden="true">{toneHand(tone)}</span>
    </button>

    <PopoverMenu
        id={menuId}
        {anchor}
        placement="above"
        align="end"
        role="menu"
        aria-label="Skin tone"
        onkeydown={onKeyDown}
        ontoggle={(event) => {
            open = event.newState === "open";
            if (open) {
                items(event.currentTarget).find((item) => item.ariaChecked === "true")?.focus();
            }
        }}
    >
        <div class="emoji-preview__tones">
            {#each skinTones as option (option)}
                <button
                    type="button"
                    class="emoji-preview__option"
                    role="menuitemradio"
                    aria-checked={option === tone}
                    aria-label={toneLabel(option)}
                    tabindex={option === tone ? 0 : -1}
                    onclick={() => onTone(option)}
                >
                    <span aria-hidden="true">{toneHand(option)}</span>
                </button>
            {/each}
        </div>
    </PopoverMenu>
</div>

<style>
@layer components {
    .emoji-preview {
        display: flex;
        flex: none;
        align-items: center;
        gap: var(--space-3);
        min-block-size: 3.5rem;
        padding: var(--space-1) var(--space-2) var(--space-1) var(--space-3);
        border-block-start: 1px solid var(--border);
    }

    .emoji-preview__emoji {
        display: flex;
        flex: 1;
        align-items: center;
        gap: var(--space-3);
        min-inline-size: 0;
    }

    .emoji-preview__hint {
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .emoji-preview__char {
        flex: none;
        font-size: 1.75rem;
        line-height: 1;
    }

    .emoji-preview__image {
        flex: none;
        inline-size: 2rem;
        block-size: 2rem;
        object-fit: contain;
    }

    .emoji-preview__text {
        display: grid;
        min-inline-size: 0;
        font-size: var(--text-meta);
        line-height: var(--leading-tight);
    }

    .emoji-preview__label,
    .emoji-preview__code {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .emoji-preview__label {
        font-weight: 600;
    }

    .emoji-preview__code {
        color: var(--muted);
    }

    .emoji-preview__tone {
        display: grid;
        flex: none;
        place-items: center;
        inline-size: var(--size-target);
        block-size: var(--size-target);
        padding: 0;
        border: 1px solid transparent;
        border-radius: var(--radius-md);
        background: transparent;
        font-size: 1.25rem;
        line-height: 1;
        cursor: pointer;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:active {
            scale: var(--scale-press);
        }

        &[aria-expanded="true"] {
            background: var(--accent-soft);
        }
    }

    .emoji-preview__tones {
        display: flex;
        gap: var(--space-1);
    }

    .emoji-preview__option {
        display: grid;
        flex: none;
        place-items: center;
        inline-size: var(--size-target);
        block-size: var(--size-target);
        padding: 0;
        border: 0;
        border-radius: var(--radius-md);
        background: transparent;
        font-size: 1.25rem;
        line-height: 1;
        cursor: pointer;
        transition: background-color var(--duration-fast) var(--ease-out);

        &[aria-checked="true"] {
            background: var(--accent-soft);
        }
    }

    @media (hover: hover) {
        .emoji-preview__tone:not([aria-expanded="true"]):hover,
        .emoji-preview__option:not([aria-checked="true"]):hover {
            background: var(--soft);
        }
    }
}
</style>
