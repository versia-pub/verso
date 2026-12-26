<script lang="ts">
import type { CustomEmoji } from "../../api/mod.ts";
import { emojiParts } from "./emoji.ts";

type Props = {
    /** Plain text, whose `:shortcode:`s of `emojis` are shown as pictures. */
    text: string;
    emojis: readonly CustomEmoji[];
};

let { text, emojis }: Props = $props();

const parts = $derived(emojiParts(text, emojis));
</script>

{#each parts as part}{#if part.type === "text"}{part.text}{:else}<img
    class="emoji-text__emoji"
    src={part.emoji.static_url}
    alt=":{part.emoji.shortcode}:"
    title=":{part.emoji.shortcode}:"
/>{/if}{/each}

<style>
@layer components {
    .emoji-text__emoji {
        height: var(--emoji-height);
        vertical-align: var(--emoji-shift);
    }
}
</style>
