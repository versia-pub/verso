<script lang="ts">
import ChartBar from "@lucide/svelte/icons/chart-bar";
import ImagePlus from "@lucide/svelte/icons/image-plus";
import SmilePlus from "@lucide/svelte/icons/smile-plus";
import TriangleAlert from "@lucide/svelte/icons/triangle-exclamation-point";
import Type from "@lucide/svelte/icons/type";
import Button from "../../ui/button.svelte";
import { Menu, MenuContent, MenuItem } from "../../ui/menu/mod.ts";
import type { ComposerState } from "./composer-state.svelte.ts";
import type { Emoji } from "../emoji/emoji-catalog.ts";
import EmojiPanel from "../emoji/emoji-panel.svelte";
import EmojiPicker from "../emoji/emoji-picker.svelte";
import { insertIcons } from "./insert-icons.ts";
import type { Insert } from "./inserts.ts";

type Props = {
    composer: ComposerState;
    /** The `anchor-name` the emoji picker opens beside. */
    anchor: string;
    /** Whether the content warning field shows. */
    spoilerShown: boolean;
    /** Called to show or hide the content warning field. */
    onSpoiler: () => void;
    /** Called to add or remove the poll. */
    onPoll: () => void;
    /** Called with an emoji picked, to put in the post. */
    onEmoji: (emoji: Emoji) => void;
    /** The text blocks the post's field offers, none when it takes plain text. */
    blocks: readonly Insert[];
    /** Called with a block picked, to turn the cursor's line into it. */
    onBlock: (insert: Insert) => void;
    /** Whether the post's field has focus. */
    editorFocused: () => boolean;
    /** Called to put the cursor in the post's field. */
    onEditor: () => void;
};

let {
    composer,
    anchor,
    spoilerShown,
    onSpoiler,
    onPoll,
    onEmoji,
    blocks,
    onBlock,
    editorFocused,
    onEditor,
}: Props = $props();

const id = $props.id();
const pickerId = `${id}-emoji`;

const { limits } = $derived(composer);
const draft = $derived(composer.draft);

let input = $state<HTMLInputElement>();
let panel = $state<ReturnType<typeof EmojiPanel>>();
let emojiOpen = $state(false);
// Whether the cursor was in the field when the Text style menu opened, which Escape returns it to.
let fromEditor = false;

const emojiOff = $derived(composer.emoji.catalog === undefined);

/** Opens the emoji picker, unless it can't be used now. */
export const openEmoji = (): void => {
    if (!emojiOff) panel?.show();
};

/** Opens the file picker, unless media can't be added now. */
export const pickMedia = (): void => {
    if (composer.canAddMedia) input?.click();
};
</script>

<div class="composer-tools">
    <input
        bind:this={input}
        hidden
        type="file"
        multiple
        accept={limits.supportedMimeTypes?.join(",")}
        onchange={(event) => {
            void composer.addFiles([...event.currentTarget.files ?? []]);
            event.currentTarget.value = "";
        }}
    />
    <Button
        variant="icon"
        aria-label="Add media"
        aria-disabled={!composer.canAddMedia}
        onclick={pickMedia}
    >
        <ImagePlus size={20} aria-hidden="true" />
    </Button>
    {#if composer.edit === undefined}
        <Button
            variant="icon"
            aria-label="Poll"
            aria-pressed={draft.poll !== null}
            aria-disabled={draft.poll === null && !composer.canStartPoll}
            onclick={() => {
                if (draft.poll !== null || composer.canStartPoll) onPoll();
            }}
        >
            <ChartBar size={20} aria-hidden="true" />
        </Button>
    {/if}
    <Button
        variant="icon"
        aria-label="Content warning"
        aria-pressed={spoilerShown}
        onclick={onSpoiler}
    >
        <TriangleAlert size={20} aria-hidden="true" />
    </Button>
    {#if blocks.length > 0}
        <Menu>
            {#snippet children(trigger)}
                <Button
                    variant="icon"
                    class="composer-tools__style"
                    {...trigger}
                    aria-label="Text style"
                    onmousedown={(event) => event.preventDefault()}
                    onclick={() => (fromEditor = editorFocused())}
                >
                    <Type size={20} aria-hidden="true" />
                </Button>
                <MenuContent
                    placement="above"
                    aria-label="Text style"
                    style="--popover-width: 15rem"
                    onkeydown={(event) => {
                        // The menu has just focused the button, but the cursor belongs in the field.
                        if (event.key === "Escape" && fromEditor) onEditor();
                    }}
                >
                    {#each blocks as insert (insert.id)}
                        {@const Icon = insertIcons[insert.id]}
                        <MenuItem onclickcapture={() => onBlock(insert)}>
                            <Icon size={20} aria-hidden="true" />
                            {insert.label}
                        </MenuItem>
                    {/each}
                </MenuContent>
            {/snippet}
        </Menu>
    {/if}
    <Button
        variant="icon"
        class="composer-tools__emoji"
        aria-label="Emoji"
        aria-haspopup="dialog"
        aria-expanded={emojiOpen}
        aria-disabled={emojiOff}
        popovertarget={emojiOff ? undefined : pickerId}
        style="anchor-name: {anchor}"
    >
        <SmilePlus size={20} aria-hidden="true" />
    </Button>
    <EmojiPanel bind:this={panel} id={pickerId} {anchor} bind:open={emojiOpen}>
        <EmojiPicker
            emoji={composer.emoji}
            id={pickerId}
            open={emojiOpen}
            onPick={onEmoji}
            onClose={() => panel?.hide()}
            focusPanel={() => panel?.focus()}
        />
    </EmojiPanel>
</div>

<style>
@layer components {
    .composer-tools {
        --button-size: var(--size-target);

        display: flex;
        flex: none;
        /* Keeps two pressed buttons side by side from merging into one shape. */
        gap: var(--space-1);
        /* The first 20px icon starts on the post's edge, and its button's box hangs outside it. */
        margin-inline-start: calc((20px - var(--size-target)) / 2);
    }

    /* The first button ends 4px inside the phone's dialog, which would clip a wider focus ring. */
    @media (width < 43.75em) {
        .composer-tools :global(.button--icon:focus-visible) {
            outline-offset: var(--line);
        }
    }

    /* Below this width the More menu has the text blocks and the footer keeps its room. */
    @media (width < 26em) {
        .composer-tools :global(.composer-tools__style) {
            display: none;
        }
    }

    /* Below this width the More menu has an Emoji item and the footer keeps its room. */
    @media (width < 22.5em) {
        .composer-tools :global(.composer-tools__emoji) {
            display: none;
        }
    }
}
</style>
