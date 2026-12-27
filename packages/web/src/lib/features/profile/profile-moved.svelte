<script lang="ts">
import type { Account } from "../../api/mod.ts";
import EmojiText from "../../ui/status/emoji-text.svelte";
import { nameOf } from "../../ui/status/name.ts";
import ProfilePerson from "./profile-person.svelte";

type Props = {
    /** The account that moved. */
    account: Account;
    /** The account it moved to. */
    moved: Account;
};

let { account, moved }: Props = $props();
</script>

<section class="profile-moved" aria-labelledby="profile-moved-text">
    <p class="profile-moved__text" id="profile-moved-text" dir="auto">
        <EmojiText text={nameOf(account)} emojis={account.emojis} /> has moved to a new account:
    </p>
    <ProfilePerson account={moved} quiet />
</section>

<style>
@layer components {
    .profile-moved {
        margin-block-start: var(--space-3);
        border-block: var(--line) solid var(--border);
        background: var(--soft);
    }

    .profile-moved__text {
        margin: 0;
        padding: var(--space-3) var(--post-inset) 0;
        color: var(--muted);
        overflow-wrap: anywhere;
    }

    /* A chip's own fill is the same as this block's. */
    .profile-moved :global(.chip) {
        background: var(--surface);
    }
}
</style>
