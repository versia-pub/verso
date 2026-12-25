<script lang="ts">
import type { Account } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import PersonRow from "../../ui/person.svelte";
import { personOf } from "../../ui/person.ts";
import EmojiText from "../../ui/status/emoji-text.svelte";
import { plainText } from "../../ui/status/plain-text.ts";
import { domainOf } from "../status/app-status.ts";
import FollowButton from "./follow-button.svelte";

type Props = {
    account: Account;
    /** Keeps the follow button soft. */
    quiet?: boolean;
};

let { account, quiet = false }: Props = $props();

const app = useApp();

const relationship = $derived(
    app.session.currentId === account.id ? undefined : app.store?.relationship(account.id),
);
const bio = $derived(plainText(account.note));
</script>

<div class="profile-person">
    <PersonRow who={personOf(account.id, account)} domain={domainOf(app)} link>
        {#if bio !== ""}
            <span class="profile-person__bio truncate" dir="auto">
                <EmojiText text={bio} emojis={account.emojis} />
            </span>
        {/if}
    </PersonRow>
    {#if relationship !== undefined}
        <div class="profile-person__action">
            <FollowButton {account} {relationship} {quiet} />
        </div>
    {/if}
</div>

<style>
@layer components {
    /* The name's link covers the row, so the avatar and the text open the profile too. */
    .profile-person {
        --size-avatar: var(--post-avatar);

        position: relative;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-2) var(--post-gap);
        padding: var(--row-pad) var(--post-inset);
    }

    .profile-person__bio {
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .profile-person__action {
        position: relative;
        flex: none;
    }
}
</style>
