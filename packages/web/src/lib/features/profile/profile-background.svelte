<script lang="ts">
import type { Account } from "../../api/mod.ts";
import EmojiText from "../../ui/status/emoji-text.svelte";
import { nameOf } from "./account-text.ts";

type Props = {
    account: Pick<Account, "background" | "display_name" | "username" | "emojis">;
    /** Whether the viewer hides profile backgrounds on this device. */
    hidden: boolean;
    /** Called when the viewer hides the backgrounds or shows them again. */
    ontoggle: () => void;
};

let { account, hidden, ontoggle }: Props = $props();
</script>

{#if account.background}
    <p class="profile-background">
        {#if !hidden}
            Background by <EmojiText text={nameOf(account)} emojis={account.emojis} /> &middot;
        {/if}
        <button class="profile-background__button" type="button"
            aria-label={hidden ? undefined : "Hide backgrounds"} onclick={ontoggle}>
            {hidden ? "Show backgrounds" : "Hide"}
        </button>
    </p>
{/if}

<style>
@layer components {
    /* Closer to the counts than the page's gap, since it belongs to them. */
    .profile-background {
        margin: calc(var(--space-3) * -1) 0 0;
        color: var(--muted);
        font-size: var(--text-meta);
        overflow-wrap: anywhere;
    }

    /* Tall enough to press, like the counts above. */
    .profile-background__button {
        padding: var(--space-2) 0;
        border: 0;
        background: none;
        color: inherit;
        font: inherit;
        text-decoration: underline;
        text-underline-offset: 0.15em;
        cursor: pointer;
    }

    @media (hover: hover) {
        .profile-background__button:hover {
            color: var(--text);
        }
    }
}
</style>
