<script lang="ts">
import Lock from "@lucide/svelte/icons/lock";
import type { Account, Relationship } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import Avatar from "../../ui/avatar.svelte";
import { avatarKey } from "../../ui/avatar-key.ts";
import Button from "../../ui/button.svelte";
import EmojiText from "../../ui/status/emoji-text.svelte";
import { originalUrl } from "../../ui/original.ts";
import { splitAcct } from "../../ui/status/handle.ts";
import { nameOf } from "../../ui/status/name.ts";
import { domainOf, instanceIconOf } from "../status/app-status.ts";
import { hasOwnHeader } from "./account-text.ts";
import FollowButton from "./follow-button.svelte";
import ProfileBadges from "./profile-badges.svelte";
import ProfileMenu from "./profile-menu.svelte";

type Props = {
    account: Account;
    /** The viewer's relationship with the account, which a signed-out viewer has none of. */
    relationship?: Relationship;
    /** Whether the menu offers "Add note", which it doesn't while the note field is shown. */
    canAddNote?: boolean;
    /** Called when the viewer chooses to add a note. */
    onaddnote?: () => void;
    /** Whether the header has a follow button, which a suspended account has none of. */
    canFollow?: boolean;
    /** Whether the banner and avatar are dimmed, for an account that moved. */
    dimmed?: boolean;
    /** The background to show in the band on phones, for an account with no header of its own. */
    background?: string;
};

let {
    account,
    relationship,
    canAddNote = false,
    onaddnote,
    canFollow = true,
    dimmed = false,
    background,
}: Props = $props();

const app = useApp();

const own = $derived(account.id === app.session.currentId);
const handle = $derived(splitAcct(account.acct, domainOf(app)));
const instanceIcon = $derived(instanceIconOf(app));
const original = $derived(originalUrl(account.url, location.origin));
const local = $derived(!account.acct.includes("@"));
</script>

{#snippet domain()}
    <span class="visually-hidden">@</span>
    {#if local && instanceIcon !== undefined}
        <img class="profile-header__icon" src={instanceIcon} alt="" />
    {/if}
    <bdi>{handle.domain}</bdi>
{/snippet}

<header class="profile-header" class:profile-header--dimmed={dimmed}>
    <div class="profile-header__banner"
        class:profile-header__banner--plain={!hasOwnHeader(account)}>
        {#if hasOwnHeader(account)}
            <picture>
                <source media="(prefers-reduced-motion: reduce)" srcset={account.header_static} />
                <img class="profile-header__image" src={account.header} alt="" />
            </picture>
        {:else if background !== undefined}
            <img class="profile-header__image profile-header__image--background" src={background}
                alt="" loading="lazy" />
        {/if}
    </div>
    <div class="profile-header__bar">
        <div class="profile-header__avatar">
            <Avatar name={nameOf(account)} src={account.avatar_static}
                data-avatar-header={avatarKey(account.acct)} />
        </div>
        {#if own}
            <Button variant="soft" href="/settings">Edit profile</Button>
        {:else if relationship !== undefined && app.relationships !== undefined}
            <div class="profile-header__actions">
                {#if canFollow}<FollowButton {account} {relationship} />{/if}
                <ProfileMenu {account} {relationship} {canAddNote} {onaddnote} />
            </div>
        {/if}
    </div>
    <div class="profile-header__identity">
        <!-- The page's heading, in the sheet, has the name without its emojis. The name's own
            direction is isolated, so the line aligns to the page's start edge, like the handle. -->
        <p class="profile-header__name" aria-hidden="true">
            <bdi dir="auto"><EmojiText text={nameOf(account)} emojis={account.emojis} /></bdi>
        </p>
        <p class="profile-header__handle">
            <bdi class="profile-header__user">@{handle.user}</bdi>
            {#if original !== undefined}
                <a class="profile-header__domain" href={original} target="_blank"
                    rel="noopener noreferrer">
                    {@render domain()}
                    <span class="visually-hidden"> (original profile)</span>
                </a>
            {:else}
                <span class="profile-header__domain">{@render domain()}</span>
            {/if}
            {#if account.locked}
                <Lock class="profile-header__lock" size={14} role="img" aria-label="Locked account" />
            {/if}
        </p>
    </div>
    <ProfileBadges {account} followsYou={relationship?.followed_by ?? false}
        muted={relationship?.muting ?? false} />
</header>

<style>
@layer components {
    .profile-header {
        --avatar-ring: 4px;

        display: grid;
        gap: var(--space-3);
    }

    /* The header image is as wide as the sheet, and runs up through the sheet's top padding. */
    .profile-header__banner {
        aspect-ratio: 3 / 1;
        min-height: 6rem;
        margin-block-start: calc(var(--space-2) * -1);
        overflow: hidden;
        border-start-start-radius: calc(var(--radius-lg) - 1px);
        border-start-end-radius: calc(var(--radius-lg) - 1px);
        background: var(--soft);

        &.profile-header__banner--plain {
            background: linear-gradient(135deg, var(--accent-soft), var(--accent-strong));
        }
    }

    .profile-header__image {
        display: block;
        width: 100%;
        height: 100%;
        object-fit: cover;
    }

    /* Wide screens show the background behind the app, so only phones show it here. */
    .profile-header__image--background {
        display: none;
    }

    .profile-header.profile-header--dimmed {
        & .profile-header__banner,
        & .profile-header__avatar :global(.avatar) {
            /* Opacity alone leaves the plain banner's pale gradient nearly invisible in light theme. */
            opacity: 0.7;
            filter: grayscale(1);
        }
    }

    /* Starts at the banner's edge, with the avatar half over it and the button under it. */
    .profile-header__bar {
        display: flex;
        align-items: flex-end;
        justify-content: space-between;
        gap: var(--space-3);
        margin-block-start: calc(var(--space-3) * -1);
        padding: var(--space-2) var(--post-inset) 0;
    }

    .profile-header__actions {
        display: flex;
        gap: var(--space-2);
    }

    .profile-header__avatar {
        --avatar-size: 6rem;

        flex: none;
        margin-block-start: calc(-1 * (var(--avatar-size) / 2 + var(--avatar-ring) +
            var(--space-2)));
        padding: var(--avatar-ring);
        border-radius: calc(var(--radius-md) + var(--avatar-ring));
        background: var(--surface);
    }

    .profile-header__identity {
        padding-inline: var(--post-inset);
    }

    .profile-header__name {
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--text-2xl);
        font-weight: 700;
        letter-spacing: var(--tracking-heading);
        line-height: var(--leading-tight);
        overflow-wrap: anywhere;
        text-wrap: balance;
        white-space: pre-line;
    }

    .profile-header__handle {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-1) 0.375rem;
        margin: var(--space-1) 0 0;
        color: var(--muted);
        font-size: var(--text-md);
    }

    .profile-header__user {
        min-width: 0;
        overflow-wrap: anywhere;
    }

    .profile-header__domain {
        display: inline-flex;
        align-items: center;
        gap: 0.25rem;
        min-width: 0;
        padding: 1px 0.375rem;
        border-radius: var(--radius-xs);
        background: var(--soft);
        font-size: var(--text-xs);
        font-weight: 600;
        overflow-wrap: anywhere;
    }

    a.profile-header__domain {
        color: inherit;
        text-decoration: underline dotted;
        text-underline-offset: 0.2em;

        &:hover,
        &:focus-visible {
            text-decoration-style: solid;
        }
    }

    .profile-header__handle :global(.profile-header__lock) {
        flex: none;
        color: var(--muted);
    }

    .profile-header__icon {
        flex: none;
        width: 12px;
        height: 12px;
        border-radius: 3px;
        object-fit: cover;
    }

    @media (width < 43.75em) {
        .profile-header__avatar {
            --avatar-size: 5rem;
        }

        /* The sheet runs to the window's edges, so the image does too. */
        .profile-header__banner {
            border-radius: 0;
        }

        .profile-header__image--background {
            display: block;
        }
    }
}
</style>
