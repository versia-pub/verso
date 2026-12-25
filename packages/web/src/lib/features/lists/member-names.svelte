<script lang="ts">
import type { Account } from "../../api/mod.ts";
import EmojiText from "../../ui/status/emoji-text.svelte";
import { nameOf } from "../../ui/status/name.ts";
import { memberLine } from "./member-names.ts";

type Props = {
    accounts: readonly Account[];
    /** Whether the list has more members than `accounts`. */
    more: boolean;
};

let { accounts, more }: Props = $props();

const line = $derived(memberLine(accounts, more));
let restWidth = $state(0);
// Measured in whole pixels, so one more keeps a rounded-down rest from being cut.
const taken = $derived(line.rest === "" ? 0 : restWidth + 1);
</script>

<!-- The faces, which a screen reader skips, say what the names are. -->
{#if accounts.length > 0}<span
    class="visually-hidden member-names__label">{"Members: "}</span>{/if}<span
    class="member-names__named"
    style:--member-names-rest="{taken}px"
>{#each line.named as piece}{#if piece.type === "name"}<bdi><EmojiText
    text={nameOf(piece.member)}
    emojis={piece.member.emojis}
/></bdi>{:else}{piece.text}{/if}{/each}</span>{#if line.rest !== ""}<span
    class="member-names__rest" bind:offsetWidth={restWidth}>{line.rest}</span>{/if}

<!-- Inline blocks, as copied text gets a line break between flex or grid items. -->
<style>
@layer components {
    /* Keeps the space after "Members:" in copied text. */
    .member-names__label {
        white-space: pre;
    }

    .member-names__named,
    .member-names__rest {
        display: inline-block;
        vertical-align: top;
    }

    .member-names__named {
        max-width: calc(100% - var(--member-names-rest));
        overflow: hidden;
        text-overflow: ellipsis;
    }

    /* Keeps the space before "and". */
    .member-names__rest {
        white-space: pre;
    }
}
</style>
