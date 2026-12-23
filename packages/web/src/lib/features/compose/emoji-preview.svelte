<script lang="ts">
import { Menu, MenuContent } from "../../ui/menu/mod.ts";
import type { Emoji } from "./emoji-catalog.ts";
import { emojiChar, toneHand, toneLabel } from "./picker-view.ts";
import { type SkinTone, skinTones } from "./skin-tone.ts";

type Props = {
    /** The emoji with the cursor, if any. */
    emoji: Emoji | undefined;
    tone: SkinTone;
    /** Called with the tone chosen. */
    onTone: (tone: SkinTone) => void;
};

let { emoji, tone, onTone }: Props = $props();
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

    <Menu>
        {#snippet children(trigger)}
            <button
                {...trigger}
                type="button"
                class="emoji-preview__tone"
                aria-label="Skin tone: {toneLabel(tone)}"
            >
                <span aria-hidden="true">{toneHand(tone)}</span>
            </button>
            <MenuContent
                orientation="horizontal"
                placement="above"
                align="end"
                anchored
                aria-label="Skin tone"
            >
                <div class="emoji-preview__tones">
                    {#each skinTones as option (option)}
                        <button
                            type="button"
                            class="emoji-preview__option"
                            data-menu-item=""
                            role="menuitemradio"
                            aria-checked={option === tone}
                            aria-label={toneLabel(option)}
                            tabindex={-1}
                            onclick={() => onTone(option)}
                        >
                            <span aria-hidden="true">{toneHand(option)}</span>
                        </button>
                    {/each}
                </div>
            </MenuContent>
        {/snippet}
    </Menu>
</div>

<style>
@layer components {
    .emoji-preview {
        display: flex;
        flex: none;
        align-items: center;
        gap: var(--space-3);
        min-block-size: 3.5rem;
        padding: var(--space-1) var(--space-2) var(--space-1) var(--emoji-inset);
        border-block-start: 1px solid var(--border);
    }

    /* The tone glyph sits 0.625rem inside its button, and ends on the inset. */
    @media (width < 43.75em) {
        .emoji-preview {
            padding-inline-end: calc(var(--emoji-inset) - 0.625rem);
        }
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
        border: 1px solid transparent;
        border-radius: var(--radius-md);
        font-size: 1.25rem;
        line-height: 1;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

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
        border-radius: var(--radius-md);
        font-size: 1.25rem;
        line-height: 1;
        transition:
            background-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &[aria-checked="true"] {
            background: var(--accent-soft);
        }
    }

    @media (hover: hover) {
        .emoji-preview__tone:not([aria-expanded="true"]):hover,
        .emoji-preview__option:not([aria-checked="true"]):hover {
            background: var(--hover);
        }
    }

    .emoji-preview__tone:not([aria-expanded="true"]):active,
    .emoji-preview__option:not([aria-checked="true"]):active {
        background: var(--press);
    }

    .emoji-preview__tone[aria-expanded="true"]:active,
    .emoji-preview__option[aria-checked="true"]:active {
        background: var(--accent-strong);
    }

    .emoji-preview__tone:active,
    .emoji-preview__option:active {
        scale: var(--scale-press);
    }
}
</style>
