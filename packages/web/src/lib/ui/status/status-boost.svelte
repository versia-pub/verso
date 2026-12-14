<script lang="ts">
import Repeat from "@lucide/svelte/icons/repeat";
import type { Account } from "../../api/mod.ts";
import EmojiText from "./emoji-text.svelte";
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

<StatusLine {id} icon={Repeat}>
    {#if booster.id === viewerId}
        You boosted
    {:else}
        <EmojiText text={booster.display_name || booster.username} emojis={booster.emojis} /> boosted
    {/if}
</StatusLine>
