<script lang="ts">
import type { Status as ApiStatus } from "../../api/mod.ts";
import type { StatusActions } from "../../store/actions.ts";
import type { StatusLookup } from "../../store/lookup.ts";
import type { StoreState } from "../../store/state.svelte.ts";
import Avatar from "../../ui/avatar.svelte";
import EmojiText from "../../ui/status/emoji-text.svelte";
import { fullTime, relativeTime } from "../../ui/status/time.ts";
import ThreadStatus from "../status/thread-status.svelte";
import NotificationAccounts from "./notification-accounts.svelte";
import NotificationIcon from "./notification-icon.svelte";
import NotificationRequest from "./notification-request.svelte";
import NotificationStack from "./notification-stack.svelte";
import type { FollowRequestPage, FollowRequests } from "./requests.ts";
import {
    accountCount,
    excerptLabel,
    type Person,
    personOf,
    rowKind,
    sentence,
    typeIcon,
} from "./row.ts";
import { summary } from "./summary.ts";
import { isUnread } from "./unread.ts";

type Props = {
    /** The key of the group, which is read from the store so the row updates live. */
    groupKey: string;
    store: StoreState;
    /** The instance's domain, for the handle of a local account. */
    domain: string;
    /** The instance's icon, shown beside the domain of a local account. */
    instanceIcon?: string;
    /** What the ages are measured against. */
    now: Date;
    /** The signed-in account's id. */
    viewerId?: string;
    /**
     * The marker as it was when the list was first shown, which the unread highlight is measured
     * by. Nothing is unread until it is known.
     */
    marker: { readonly id: string | undefined } | undefined;
    /** Makes the favourite, boost and bookmark buttons of a status row work. */
    actions?: StatusActions;
    /** Fetches the parents of replies. They aren't shown without it. */
    lookup?: StatusLookup;
    /** Called with the status a reply answers. The reply buttons are off without it. */
    onreply?: (status: ApiStatus) => void;
    /** Shows a message when something fails. */
    toast: (message: string) => void;
    /** Answers the follow requests. */
    requests: FollowRequests;
    /** Gets the first page of the accounts of a group. */
    loadAccounts: (groupKey: string) => Promise<FollowRequestPage>;
};

let {
    groupKey,
    store,
    domain,
    instanceIcon,
    now,
    viewerId,
    marker,
    actions,
    lookup,
    onreply,
    toast,
    requests,
    loadAccounts,
}: Props = $props();

const id = $props.id();
const listId = `${id}-accounts`;

let expanded = $state(false);

const group = $derived(store.group(groupKey));
const status = $derived(group?.status_id === undefined ? undefined : store.status(group.status_id));
const person = (accountId: string): Person =>
    personOf(accountId, store.account(accountId), store.avatarAccount(accountId));
</script>

{#snippet line(actors: readonly string[], others: number, action: string, faces = false)}
    {#each sentence({ actors, others, action }) as piece}
        {#if piece.type === "actor"}
            {@const who = person(piece.id)}
            {#if faces}
                <span
    class="notification__face"><Avatar name={who.name} src={who.avatar} size={20} /></span>
            {/if}
            {#if who.url === undefined}
                <b><EmojiText text={who.name} emojis={who.emojis} /></b>
            {:else}
                <a href={who.url}><EmojiText text={who.name} emojis={who.emojis} /></a>
            {/if}
        {:else if piece.type === "others"}
            <b>{piece.text}</b>
        {:else}
            {piece.text}
        {/if}
    {/each}
{/snippet}

{#snippet when(at: string)}
    <span class="notification__time">
    <span aria-hidden="true">· </span>
    <time datetime={at} title={fullTime(at)}>{relativeTime(at, now)}</time>
</span>
{/snippet}

{#if group !== undefined}
    {@const kind = rowKind(group.type)}
    {@const said = summary(group, status, viewerId ?? "")}
    {@const icon = typeIcon(group.type)}
    {@const unread = marker !== undefined && isUnread(group, marker.id)}
    {@const count = accountCount(group)}
    {@const people = group.sample_account_ids.map(person)}

    <div class="notification" class:notification--unread={unread}>
        {#if kind === "status"}
            <p class="notification__above">
                {#if unread}<span class="visually-hidden">Unread: </span>{/if}
                {@render line(said.actors, said.others, said.action, true)}
            </p>
            {#if status !== undefined}
                <ThreadStatus
                    {status}
                    {store}
                    {lookup}
                    {domain}
                    {instanceIcon}
                    {now}
                    {viewerId}
                    {actions}
                    {onreply}
                    {toast}
                />
            {/if}
        {:else if kind === "request"}
            {@const accountId = group.sample_account_ids.at(0)}
            {#if accountId !== undefined}
                <NotificationRequest
                    who={person(accountId)}
                    action={said.action}
                    {icon}
                    {unread}
                    {domain}
                    {requests}
                    {toast}
                />
            {/if}
        {:else}
            {@const emoji = group.type === "reaction" ? group.emojis?.[0] : undefined}
            {@const lead = people.at(0)}
            <div class="notification__row">
                <div class="notification__lead" class:notification__lead--tile={lead === undefined}>
                    {#if lead !== undefined}
                        <Avatar name={lead.name} src={lead.avatar} />
                        {#if icon !== undefined}
                            <span class="notification__badge">
                                <NotificationIcon {icon} {emoji} variant="badge" />
                            </span>
                        {/if}
                    {:else if icon !== undefined}
                        <NotificationIcon {icon} {emoji} />
                    {/if}
                </div>
                <div class="notification__body">
                    {#if count > 1}
                        <NotificationStack
                            people={people.slice(1)}
                            {count}
                            {expanded}
                            controls={listId}
                            ontoggle={() => (expanded = !expanded)}
                        />
                    {/if}
                    <p class="notification__sentence">
                        {#if unread}<span class="visually-hidden">Unread: </span>{/if}
                        {@render line(said.actors, said.others, said.action)}
                        {#if emoji !== undefined}<span class="visually-hidden"> with {emoji.emoji}</span>{/if}
                        {#if status === undefined && group.latest_page_notification_at !== undefined}
                            {" "}{@render when(group.latest_page_notification_at)}
                        {/if}
                    </p>
                    {#if expanded && count > 1}
                        <NotificationAccounts
                            id={listId}
                            {people}
                            {count}
                            {groupKey}
                            {loadAccounts}
                            {domain}
                        />
                    {/if}
                    {#if status !== undefined}
                        <p class="notification__meta">
                            <a class="notification__excerpt" href={status.url}>
                                <span class="notification__excerpt-text">{excerptLabel(status)}</span>
                            </a>
                            {#if group.latest_page_notification_at !== undefined}
                                {@render when(group.latest_page_notification_at)}
                            {/if}
                        </p>
                    {/if}
                </div>
            </div>
        {/if}
    </div>
{/if}

<style>
@layer components {
    .notification {
        position: relative;

        /* Names and excerpts read as text; the underline shows they are links on hover. */
        a {
            text-decoration: none;

            &:hover,
            &:focus-visible {
                text-decoration: underline;
            }
        }

        /* The unread marker. No tint: in dark mode it matches `--soft` and hides the buttons. */
        &.notification--unread {
            &::before {
                content: "";
                position: absolute;
                inset-block: 0;
                inset-inline-start: 0;
                width: 3px;
                background: var(--accent);
            }
        }
    }

    .notification__row {
        display: flex;
        gap: var(--post-gap);
        padding: 0.875rem var(--post-inset);
    }

    /* Only as tall as the avatar, so the badge sits on its corner and not the row's. */
    .notification__lead {
        --size-avatar: var(--post-avatar);

        position: relative;
        display: flex;
        flex: none;
        align-self: flex-start;
        width: var(--post-avatar);

        &.notification__lead--tile {
            justify-content: flex-end;
        }
    }

    .notification__badge {
        position: absolute;
        inset-block-end: -4px;
        inset-inline-end: -4px;
        display: flex;
    }

    .notification__body {
        display: grid;
        flex: 1;
        grid-template-columns: minmax(0, 1fr);
        justify-items: start;
        gap: var(--space-1);
    }

    /* Lines up with the status's text, like its boost line. */
    .notification__above {
        margin: 0;
        padding: var(--space-3) var(--post-inset) 0;
        padding-inline-start: calc(var(--post-inset) + var(--post-avatar) +
            var(--post-gap));
        color: var(--muted);
        font-size: var(--text-sm);
        font-weight: 600;
        overflow-wrap: anywhere;
    }

    .notification__above a {
        color: inherit;
    }

    .notification__face {
        display: inline-flex;
        margin-inline-end: var(--space-1);
        vertical-align: -0.3em;
    }

    .notification__sentence {
        margin: 0;
        overflow-wrap: anywhere;
    }

    .notification__sentence a {
        color: var(--text);
    }

    /* The excerpt is cut to one line so the time stays beside it. */
    .notification__meta {
        display: flex;
        max-width: 100%;
        margin: 0;
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .notification__time {
        flex: none;
        color: var(--muted);
        font-size: var(--text-meta);
        white-space: nowrap;
    }

    .notification__excerpt {
        min-width: 0;
        margin-inline-end: var(--space-1);
        position: relative;
        color: inherit;
        font-weight: 400;

        &::after {
            content: "";
            position: absolute;
            inset: calc((1lh - var(--size-target)) / 2) 0;
        }
    }

    .notification__excerpt-text {
        display: block;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
}
</style>
