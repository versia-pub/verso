<script lang="ts">
import Lock from "@lucide/svelte/icons/lock";
import type { Account, Relationship } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import Avatar from "../../ui/avatar.svelte";
import { avatarKey } from "../../ui/avatar-key.ts";
import Chip from "../../ui/chip.svelte";
import EmojiText from "../../ui/status/emoji-text.svelte";
import { originalUrl } from "../../ui/original.ts";
import { splitAcct } from "../../ui/status/handle.ts";
import { nameOf } from "../../ui/status/name.ts";
import { domainOf, instanceIconOf } from "../status/app-status.ts";
import { hasOwnHeader } from "./account-text.ts";
import FollowButton from "./follow-button.svelte";
import ProfileBadges from "./profile-badges.svelte";
import ProfileMenu from "./profile-menu.svelte";
import "./profile-top.css";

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

<header class="profile-header profile-top" class:profile-header--dimmed={dimmed}>
    <div class="profile-header__banner profile-top__banner"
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
    <div class="profile-header__bar profile-top__bar">
        <div class="profile-header__avatar profile-top__avatar">
            <Avatar name={nameOf(account)} src={account.avatar_static}
                data-avatar-header={avatarKey(account.acct)} />
        </div>
        {#if !own && relationship !== undefined && app.relationships !== undefined}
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
            <Chip class="profile-header__domain" href={original}
                target={original === undefined ? undefined : "_blank"}
                rel={original === undefined ? undefined : "noopener noreferrer"}>
                <span class="visually-hidden">@</span>
                {#if local && instanceIcon !== undefined}
                    <img class="profile-header__icon" src={instanceIcon} alt="" />
                {/if}
                <bdi>{handle.domain}</bdi>
                {#if original !== undefined}
                    <span class="visually-hidden"> (original profile)</span>
                {/if}
            </Chip>
            {#if account.locked}
                <Lock class="profile-header__lock" size={16} role="img" aria-label="Locked account" />
            {/if}
        </p>
    </div>
    <ProfileBadges {account} followsYou={relationship?.followed_by ?? false}
        muted={relationship?.muting ?? false} />
</header>

<style>
@layer components {
    .profile-header {
        grid-template-columns: minmax(0, 1fr);
    }

    /* The header image is as wide as the sheet, and runs up through the sheet's top padding. */
    .profile-header__banner {
        /* Without a width, large text widens the banner past the screen through its least height. */
        width: 100%;
        margin-block-start: calc(var(--space-2) * -1);
        overflow: hidden;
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

    .profile-header__bar {
        flex-wrap: wrap;
        gap: var(--space-3);
    }

    .profile-header__actions {
        display: flex;
        gap: var(--space-2);
    }

    .profile-header__identity {
        padding-inline: var(--post-inset);
    }

    .profile-header__name {
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--text-xl);
        font-weight: 600;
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
        gap: var(--space-1);
        margin: var(--space-1) 0 0;
        color: var(--muted);
        font-size: var(--text-md);
    }

    .profile-header__user {
        min-width: 0;
        overflow-wrap: anywhere;
    }

    .profile-header__handle :global(.profile-header__domain) {
        overflow-wrap: anywhere;
    }

    .profile-header__handle :global(.profile-header__lock) {
        flex: none;
        color: var(--muted);
    }

    .profile-header__icon {
        flex: none;
        width: 12px;
        height: 12px;
        border-radius: var(--radius-sm);
        object-fit: cover;
    }

    @media (width < 43.75em) {
        .profile-header__image--background {
            display: block;
        }
    }
}
</style>
