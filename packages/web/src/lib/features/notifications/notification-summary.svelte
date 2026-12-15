<script lang="ts">
import type { Account, NotificationGroup, Status } from "../../api/mod.ts";
import type { Page } from "../../load/paged-list.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import Avatar from "../../ui/avatar.svelte";
import { collapse } from "../../ui/motion.ts";
import { postPath } from "../../ui/status/post-path.ts";
import { domainOf } from "../status/app-status.ts";
import NotificationAccounts from "./notification-accounts.svelte";
import NotificationIcon from "./notification-icon.svelte";
import NotificationSentence from "./notification-sentence.svelte";
import NotificationStack from "./notification-stack.svelte";
import NotificationStatus from "./notification-status.svelte";
import NotificationTime from "./notification-time.svelte";
import { accountCount, excerptLabel, type IconKey, type Person } from "./row.ts";
import type { Summary } from "./summary.ts";

type Props = {
    group: NotificationGroup;
    /** The status the group is about, once the store has it. */
    status: Status | undefined;
    said: Summary;
    icon: IconKey;
    /** Looks up an account of the group. */
    person: (accountId: string) => Person;
    unread: boolean;
    /** Shows `status` as the start of its text and its actions, rather than a one-line excerpt. */
    post: boolean;
    /** What the ages are measured against. */
    now: Date;
    /** Gets the first page of the accounts of a group. */
    loadAccounts: (groupKey: string) => Promise<Page<Account>>;
};

let { group, status, said, icon, person, unread, post, now, loadAccounts }: Props = $props();

const app = useApp();
const id = $props.id();
const listId = `${id}-accounts`;

let expanded = $state(false);

const emoji = $derived(group.type === "reaction" ? group.emojis?.[0] : undefined);
const count = $derived(accountCount(group));
const people = $derived(group.sample_account_ids.map(person));
const lead = $derived(people.at(0));
</script>

<div class="notification-summary">
    <div class="notification-summary__lead"
        class:notification-summary__lead--tile={lead === undefined}>
        {#if lead !== undefined}
            <Avatar name={lead.name} src={lead.avatar} />
            <span class="notification-summary__badge">
                <NotificationIcon {icon} {emoji} variant="badge" />
            </span>
        {:else}
            <NotificationIcon {icon} {emoji} />
        {/if}
    </div>
    <div class="notification-summary__body">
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
        <div class="notification-summary__said">
            <NotificationSentence {said} {person} {unread}>
                {#if emoji !== undefined}<span class="visually-hidden"> with {emoji.emoji}</span>{/if}
                {#if post && status !== undefined}
                    {@const shown = status.reblog ?? status}
                    {" "}<NotificationTime at={shown.created_at} {now} href={postPath(shown)} />
                {:else if status === undefined && group.latest_page_notification_at !== undefined}
                    {" "}<NotificationTime at={group.latest_page_notification_at} {now} />
                {/if}
            </NotificationSentence>
            {#if expanded && count > 1}
                <div id={listId} transition:collapse>
                    <NotificationAccounts
                        {people}
                        {count}
                        groupKey={group.group_key}
                        {loadAccounts}
                        domain={domainOf(app)}
                    />
                </div>
            {/if}
        </div>
        {#if post && status !== undefined}
            <NotificationStatus {status} />
        {:else if status !== undefined}
            <p class="notification-summary__meta">
                <a class="notification-summary__excerpt" href={postPath(status.reblog ?? status)}>
                    <span class="notification-summary__excerpt-text">{excerptLabel(status)}</span>
                </a>
                {#if group.latest_page_notification_at !== undefined}
                    {" "}<NotificationTime at={group.latest_page_notification_at} {now} />
                {/if}
            </p>
        {/if}
    </div>
</div>

<style>
@layer components {
    .notification-summary {
        display: flex;
        gap: var(--post-gap);
        padding: 0.875rem var(--post-inset);
    }

    /* Only as tall as the avatar, so the badge sits on its corner and not the row's. */
    .notification-summary__lead {
        --size-avatar: var(--post-avatar);

        position: relative;
        display: flex;
        flex: none;
        align-self: flex-start;
        width: var(--post-avatar);

        &.notification-summary__lead--tile {
            justify-content: flex-end;
        }
    }

    .notification-summary__badge {
        position: absolute;
        inset-block-end: -6px;
        inset-inline-end: -6px;
        display: flex;
    }

    .notification-summary__body {
        display: grid;
        flex: 1;
        grid-template-columns: minmax(0, 1fr);
        justify-items: start;
        gap: var(--space-1);
    }

    .notification-summary__said {
        justify-self: stretch;
        min-width: 0;
    }

    /* The excerpt is cut to one line so the time stays beside it. */
    .notification-summary__meta {
        display: flex;
        max-width: 100%;
        margin: 0;
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .notification-summary__excerpt {
        min-width: 0;
        margin-inline-end: var(--space-1);
        position: relative;
        color: inherit;
        font-weight: 400;
        text-decoration: none;

        &:hover,
        &:focus-visible {
            text-decoration: underline;
        }

        &::after {
            content: "";
            position: absolute;
            inset: calc((1lh - var(--size-target)) / 2) 0;
        }
    }

    .notification-summary__excerpt-text {
        display: block;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }
}
</style>
