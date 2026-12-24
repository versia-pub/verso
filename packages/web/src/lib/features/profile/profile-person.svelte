<script lang="ts">
import type { Account } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import Avatar from "../../ui/avatar.svelte";
import { avatarKey } from "../../ui/avatar-key.ts";
import AccountHandle from "../../ui/status/account-handle.svelte";
import EmojiText from "../../ui/status/emoji-text.svelte";
import { nameOf, plainNameOf } from "../../ui/status/name.ts";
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
    <Avatar name={plainNameOf(account)} src={account.avatar}
        data-avatar={avatarKey(account.acct)} />
    <div class="profile-person__text">
        <a class="profile-person__name" href="/@{account.acct}">
            <EmojiText text={nameOf(account)} emojis={account.emojis} />
        </a>
        <AccountHandle acct={account.acct} domain={domainOf(app)} />
        {#if bio !== ""}
            <span class="profile-person__bio" dir="auto">
                <EmojiText text={bio} emojis={account.emojis} />
            </span>
        {/if}
    </div>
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

        &:hover .profile-person__name {
            text-decoration: underline;
        }
    }

    .profile-person__text {
        display: grid;
        /* The button wraps below once the text has less room than this. */
        flex: 1 1 5rem;
        min-width: 0;
    }

    .profile-person__name {
        color: var(--text);
        font-family: var(--font-display);
        font-weight: 600;
        overflow-wrap: anywhere;
        text-decoration: none;

        &::after {
            position: absolute;
            inset: 0;
            content: "";
        }

        &:focus-visible {
            outline: none;
        }

        &:focus-visible::after {
            outline: var(--focus-width) solid var(--focus-ring);
            outline-offset: calc(-1 * var(--focus-width));
        }
    }

    .profile-person__bio {
        overflow: hidden;
        color: var(--muted);
        font-size: var(--text-meta);
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .profile-person__action {
        position: relative;
        flex: none;
    }
}
</style>
