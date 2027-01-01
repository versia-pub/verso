<script lang="ts">
import type { Snippet } from "svelte";
import type { MediaAttachment, Visibility } from "../../api/mod.ts";
import Avatar from "../../ui/avatar.svelte";
import { avatarKey } from "../../ui/avatar-key.ts";
import type { Person } from "../../ui/person.ts";
import { capitalised, mediaNoun } from "../../ui/status/labels.ts";
import RelativeTime from "../../ui/status/relative-time.svelte";
import VisibilityMarker from "../../ui/status/visibility-marker.svelte";
import NotificationIcon from "./notification-icon.svelte";
import NotificationName from "./notification-name.svelte";
import { othersLabel } from "./row.ts";
import type { IconKey } from "./summary.ts";

type Props = {
    /** The block class of what the row is. */
    class: "notification-summary" | "notification-request";
    /** The account to name. Without one, `message` stands in its place. */
    lead: Person | undefined;
    /** How many more accounts than `lead`. */
    others?: number;
    message?: Snippet;
    /** Whether the row is unread, which a screen reader is told. */
    unread: boolean;
    /** Without one, the avatar has no badge. */
    icon?: IconKey;
    /** A reaction's emoji, in place of the icon. */
    emoji?: { readonly emoji: string; readonly emoji_url: string | null };
    /** When it happened, as an ISO time. No time is shown without it. */
    at?: string;
    /** Who can see the post of that time, shown before it unless it is public. */
    visibility?: Visibility;
    /** The second line. */
    what?: Snippet;
    /** Whether `what` is what someone said to the viewer. */
    said?: boolean;
    /** The post's picture, at the end of the row. */
    picture?: MediaAttachment;
    /** What is under the second line. */
    children?: Snippet;
};

let {
    class: block,
    lead,
    others = 0,
    message,
    unread,
    icon,
    emoji,
    at,
    visibility,
    what,
    said = false,
    picture,
    children,
}: Props = $props();
</script>

<div
    class={["notification-row", block]}
    class:notification-row--message={lead === undefined && what === undefined &&
        picture === undefined}
>
    <!-- The name is the same link, for the keyboard and screen readers. -->
    <svelte:element
        this={lead?.href === undefined ? "span" : "a"}
        class="notification-row__face"
        class:notification-row__face--tile={lead === undefined}
        href={lead?.href}
        tabindex={lead?.href === undefined ? undefined : -1}
        aria-hidden={lead?.href === undefined ? undefined : "true"}
    >
        {#if lead !== undefined}
            <Avatar name={lead.name} src={lead.avatar}
                data-avatar={lead.href === undefined ? undefined : avatarKey(lead.acct)} />
            {#if icon !== undefined}
                <NotificationIcon {icon} {emoji} variant="badge" />
            {/if}
        {:else if icon !== undefined}
            <NotificationIcon {icon} {emoji} />
        {/if}
    </svelte:element>
    <div class="notification-row__main">
        <div class="notification-row__top">
            <p class="notification-row__who"
                class:notification-row__who--message={lead === undefined}>
                {#if unread}<span class="visually-hidden">Unread: </span>{/if}
                {#if lead === undefined}
                    {@render message?.()}
                {:else}
                    <NotificationName who={lead} />
                    {#if others > 0}
                        <span class="notification-row__count">
                            <span aria-hidden="true">+{others}</span>
                            <span class="visually-hidden">and {othersLabel(others)}</span>
                        </span>
                    {/if}
                {/if}
            </p>
            {#if at !== undefined}
                <span class="notification-row__when">
                    {#if visibility !== undefined}
                        <VisibilityMarker {visibility} />
                    {/if}
                    <RelativeTime {at} />
                </span>
            {/if}
        </div>
        {#if what !== undefined}
            <p class="notification-row__what" class:notification-row__what--said={said}>
                {@render what()}
            </p>
        {/if}
        {@render children?.()}
    </div>
    {#if picture !== undefined}
        <img
            class="notification-row__picture"
            src={picture.preview_url ?? undefined}
            alt={picture.description || capitalised(mediaNoun(picture.type))}
            loading="lazy"
        />
    {/if}
</div>

<style>
@layer components {
    .notification-row {
        /* What the rings around the badge and the faces are tinted with too. */
        --row-tint: transparent;
        --stack-tint: var(--row-tint);

        /* What a link in the second line or the message covers. */
        position: relative;
        display: flex;
        align-items: flex-start;
        gap: var(--space-3);
        padding: var(--space-2) var(--post-inset);
        background: var(--row-tint);

        /* A row that opens a post is tinted, but not under what has a press of its own. */
        &:has(:global(.cover-link)) {
            @media (hover: hover) {
                &:hover:not(:has(:global(:is(.notification-stack, .notification-summary__list):hover))) {
                    --row-tint: var(--hover);
                }
            }

            &:has(:global(.cover-link:active)) {
                --row-tint: var(--press);
            }
        }
    }

    .notification-row--message {
        align-items: center;
    }

    /* Only as tall as the avatar, so the badge sits on its corner and not the row's. */
    .notification-row__face {
        position: relative;
        display: flex;
        flex: none;

        /* Above the row's link to its post. */
        &:any-link {
            z-index: 1;

            &::after {
                content: "";
                position: absolute;
                inset: min(0px, calc((100% - var(--size-target)) / 2));
            }
        }
    }

    .notification-row__face--tile {
        justify-content: center;
        width: var(--size-avatar);
    }

    .notification-row__main {
        display: grid;
        flex: 1;
        grid-template-columns: minmax(0, 1fr);
        min-width: 0;
    }

    /* The time goes below the name before either is squeezed out, as with enlarged text. */
    .notification-row__top {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        column-gap: var(--space-2);
    }

    .notification-row__who {
        display: flex;
        flex: 1 1 4rem;
        align-items: baseline;
        gap: var(--space-1);
        min-width: 0;
        margin: 0;

        & :global(.notification-name) {
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        /* Above the row's link to its post. */
        & :global(.notification-name:any-link) {
            position: relative;
            z-index: 1;
        }
    }

    /* It wraps by itself, so the time stays on its first line while a word fits beside it. */
    .notification-row__who--message {
        display: block;
        flex-basis: 0;
        min-width: min-content;
        overflow-wrap: break-word;
    }

    .notification-row__count {
        flex: none;
        color: var(--muted);
    }

    .notification-row__when {
        flex: none;
        margin-inline-start: auto;
        color: var(--muted);
        white-space: nowrap;

        /* Above the row's link, so their tooltips show. */
        & :global(:is(.visibility-marker, .relative-time)) {
            position: relative;
            z-index: 1;
        }

        & :global(.visibility-marker) {
            margin-inline-end: var(--space-1);
        }
    }

    /* Not positioned, or it would cut its link's cover to its own box. */
    .notification-row__what {
        display: -webkit-box;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 2;
        line-clamp: 2;
        margin: 0;
        overflow: hidden;
        color: var(--muted);
        overflow-wrap: anywhere;
    }

    .notification-row__what--said {
        -webkit-line-clamp: 4;
        line-clamp: 4;
        color: var(--text);
    }

    .notification-row__picture {
        flex: none;
        width: var(--size-avatar);
        height: var(--size-avatar);
        border-radius: var(--radius-md);
        object-fit: cover;
        outline: var(--line) solid var(--image-outline);
        outline-offset: calc(-1 * var(--line));
    }
}
</style>
