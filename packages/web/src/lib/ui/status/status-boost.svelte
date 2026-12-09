<script lang="ts">
import Repeat from "@lucide/svelte/icons/repeat";
import type { Account } from "../../api/mod.ts";
import EmojiText from "./emoji-text.svelte";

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

<p {id} class="status-boost">
    <Repeat size={16} aria-hidden="true" />
    <span>
        {#if booster.id === viewerId}
            You boosted
        {:else}
            <EmojiText text={booster.display_name || booster.username} emojis={booster.emojis} /> boosted
        {/if}
    </span>
</p>

<style>
@layer components {
    .status-boost {
        display: flex;
        align-items: first baseline;
        gap: var(--space-2);
        margin: 0;
        padding: var(--space-3) var(--post-inset) 0
            calc(var(--post-inset) + var(--post-avatar) + var(--post-gap));
        color: var(--muted);
        font-size: var(--text-sm);
        font-weight: 600;
        overflow-wrap: anywhere;
    }
}
</style>
