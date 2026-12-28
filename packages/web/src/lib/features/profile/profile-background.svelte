<script lang="ts">
import type { Account } from "../../api/mod.ts";
import EmojiText from "../../ui/status/emoji-text.svelte";
import { nameOf } from "../../ui/status/name.ts";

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
        overflow-wrap: anywhere;

        /* Keeps the button's pressed area off the counts'. */
        @media (pointer: coarse) {
            margin-block-start: calc(var(--space-2) * -1);
        }
    }

    /* Tall enough to press, like the counts above. */
    .profile-background__button {
        position: relative;
        padding: var(--space-2) 0;
        text-decoration: underline;
        text-underline-offset: var(--underline-offset);

        &::after {
            content: "";
            position: absolute;
            inset: min(0px, calc((100% - var(--size-target)) / 2));
        }
    }

    @media (hover: hover) {
        .profile-background__button:hover {
            color: var(--text);
        }
    }
}
</style>
