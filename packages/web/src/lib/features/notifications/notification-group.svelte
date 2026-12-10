<script lang="ts">
import type { Status as ApiStatus } from "../../api/mod.ts";
import type { StatusActions } from "../../store/actions.ts";
import type { StatusLookup } from "../../store/lookup.ts";
import type { StoreState } from "../../store/state.svelte.ts";
import Avatar from "../../ui/avatar.svelte";
import { collapse } from "../../ui/motion.ts";
import EmojiText from "../../ui/status/emoji-text.svelte";
import ThreadStatus from "../status/thread-status.svelte";
import NotificationAccounts from "./notification-accounts.svelte";
import NotificationIcon from "./notification-icon.svelte";
import NotificationRequest from "./notification-request.svelte";
import NotificationStack from "./notification-stack.svelte";
import NotificationStatus from "./notification-status.svelte";
import NotificationTime from "./notification-time.svelte";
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
import { repliesToViewer, summary } from "./summary.ts";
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
     * The marker the list last took a snapshot of, which the unread highlight is measured by.
     * Nothing is unread until it is known.
     */
    marker: { readonly id: string | undefined } | undefined;
    /** Makes the favourite, boost and bookmark buttons of a status row work. */
    actions?: StatusActions;
    /** Fetches the parents of replies. They aren't shown without it. */
    lookup?: StatusLookup;
    /** Shows a post as a line, the start of its text and its actions, not in full. */
    compact?: boolean;
    /** Called with the status a reply answers. The reply buttons are off without it. */
    onreply?: (status: ApiStatus) => void;
    /** Shows a message when something fails. */
    toast: (message: string) => void;
    /** Answers the follow requests. */
    requests: FollowRequests;
    /** Gets the first page of the accounts of a group. */
    loadAccounts: (groupKey: string) => Promise<FollowRequestPage>;
    /** Called after a follow request in the row is answered, in place of focusing its outcome. */
    onanswered?: () => void;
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
    compact = false,
    onreply,
    toast,
    requests,
    loadAccounts,
    onanswered,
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

{#if group !== undefined}
    {@const kind = rowKind(group.type)}
    {@const said = summary(group, status, viewerId ?? "")}
    {@const icon = typeIcon(group.type, repliesToViewer(status, viewerId ?? ""))}
    {@const unread = marker !== undefined && isUnread(group, marker.id)}
    {@const count = accountCount(group)}
    {@const people = group.sample_account_ids.map(person)}

    <div class="notification" class:notification--unread={unread}>
        {#if kind === "status" && !compact}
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
                    {onanswered}
                    at={group.latest_page_notification_at}
                    {now}
                />
            {/if}
        {:else}
            {@const emoji = group.type === "reaction" ? group.emojis?.[0] : undefined}
            {@const lead = people.at(0)}
            <div class="notification__row">
                <div class="notification__lead" class:notification__lead--tile={lead === undefined}>
                    {#if lead !== undefined}
                        <Avatar name={lead.name} src={lead.avatar} />
                        <span class="notification__badge">
                            <NotificationIcon {icon} {emoji} variant="badge" />
                        </span>
                    {:else}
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
                    <!-- One grid item, so the grid's gap doesn't open or close in a jump. -->
                    <div class="notification__said">
                        <p class="notification__sentence">
                            {#if unread}<span class="visually-hidden">Unread: </span>{/if}
                            {@render line(said.actors, said.others, said.action)}
                            {#if emoji !== undefined}<span class="visually-hidden"> with {emoji.emoji}</span>{/if}
                            {#if kind === "status" && status !== undefined}
                                {@const shown = status.reblog ?? status}
                                {" "}<NotificationTime at={shown.created_at} {now} href={shown.url} />
                            {:else if status === undefined && group.latest_page_notification_at !== undefined}
                                {" "}<NotificationTime at={group.latest_page_notification_at} {now} />
                            {/if}
                        </p>
                        {#if expanded && count > 1}
                            <div id={listId} transition:collapse>
                                <NotificationAccounts {people} {count} {groupKey} {loadAccounts} {domain} />
                            </div>
                        {/if}
                    </div>
                    {#if kind === "status" && status !== undefined}
                        <NotificationStatus {status} {actions} {onreply} {toast} />
                    {:else if status !== undefined}
                        <p class="notification__meta">
                            <a class="notification__excerpt" href={status.url}>
                                <span class="notification__excerpt-text">{excerptLabel(status)}</span>
                            </a>
                            {#if group.latest_page_notification_at !== undefined}
                                {" "}<NotificationTime at={group.latest_page_notification_at} {now} />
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
        &::before {
            content: "";
            position: absolute;
            inset-block: 0;
            inset-inline-start: 0;
            width: 3px;
            /* In light, `--accent` is too faint on `--surface` to see. */
            background: light-dark(var(--focus-ring), var(--accent));
            opacity: 0;
            pointer-events: none;
            /* Only a bar that goes fades, so one on a new row is there from the start. */
            transition: opacity var(--duration-exit) var(--ease-out);
        }

        &.notification--unread::before {
            opacity: 1;
            transition: none;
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
        inset-block-end: -6px;
        inset-inline-end: -6px;
        display: flex;
    }

    .notification__body {
        display: grid;
        flex: 1;
        grid-template-columns: minmax(0, 1fr);
        justify-items: start;
        gap: var(--space-1);
    }

    .notification__said {
        justify-self: stretch;
        min-width: 0;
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

    /* Above the time's hit area, which reaches into the line over it. */
    .notification__sentence a {
        position: relative;
        z-index: 1;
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
