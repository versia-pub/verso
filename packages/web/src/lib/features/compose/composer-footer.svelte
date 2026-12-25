<script lang="ts">
import type { Snippet } from "svelte";
import type { ComposerState } from "./composer-state.svelte.ts";
import ComposerTools from "./composer-tools.svelte";
import CountRing from "./count-ring.svelte";
import type { Emoji } from "../emoji/emoji-catalog.ts";
import type { Insert } from "./inserts.ts";
import MoreMenu from "./more-menu.svelte";
import VisibilityMenu from "./visibility-menu.svelte";

type Props = {
    composer: ComposerState;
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
    /** The Post button, which the wide layout shows here. */
    post: Snippet | undefined;
};

let {
    composer,
    spoilerShown,
    onSpoiler,
    onPoll,
    onEmoji,
    blocks,
    onBlock,
    editorFocused,
    onEditor,
    post,
}: Props = $props();

const id = $props.id();
const emojiAnchor = `--emoji-${id.replaceAll(/[^a-z0-9]/gi, "")}`;

let tools = $state<ReturnType<typeof ComposerTools>>();
let more = $state<ReturnType<typeof MoreMenu>>();

/** Opens the file picker, unless media can't be added now. */
export const pickMedia = (): void => tools?.pickMedia();

/** Puts focus on the More button. */
export const focusMore = (): void => more?.focus();
</script>

<footer class="composer-dialog__footer">
    <!-- Only the tools: Save stays usable while an edit is saved. -->
    <div class="composer-dialog__tools" inert={composer.saving}>
        <ComposerTools
            bind:this={tools}
            {composer}
            anchor={emojiAnchor}
            {spoilerShown}
            {onSpoiler}
            {onPoll}
            {onEmoji}
            {blocks}
            {onBlock}
            {editorFocused}
            {onEditor}
        />
        <MoreMenu
            bind:this={more}
            {composer}
            {emojiAnchor}
            {blocks}
            {onBlock}
            onEmoji={() => tools?.openEmoji()}
        />
        {#if composer.edit === undefined}
            <VisibilityMenu
                value={composer.draft.visibility}
                onChange={(visibility) => composer.change({ visibility })}
            />
        {/if}
    </div>
    <CountRing remaining={composer.left} max={composer.limits.characters} />
    {@render post?.()}
</footer>
