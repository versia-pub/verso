<script lang="ts">
import Repeat from "@lucide/svelte/icons/repeat";
import type { Account } from "../../api/mod.ts";
import EmojiText from "./emoji-text.svelte";
import { nameOf } from "./name.ts";
import StatusLine from "./status-line.svelte";

type Props = {
    /** Who boosted the status. */
    booster: Account;
    /** The signed-in account's id, so the viewer's own boost reads "You boosted". */
    viewerId?: string;
    /** Lets an article that the line isn't inside refer to it. */
    id?: string;
};

let { booster, viewerId, id }: Props = $props();
</script>

<StatusLine {id} icon={Repeat} href="/@{booster.acct}">
    {#if booster.id === viewerId}
        You boosted
    {:else}
        <!-- A right-to-left name keeps " boosted" after it. -->
        <bdi><EmojiText text={nameOf(booster)} emojis={booster.emojis} /></bdi> boosted
    {/if}
</StatusLine>
