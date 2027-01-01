<script lang="ts">
import type { Account, NotificationGroup } from "../../api/mod.ts";
import type { Page } from "../../load/paged-list.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import { type Person, personOf } from "../../ui/person.ts";
import { domainOf } from "../status/app-status.ts";
import ThreadStatus from "../status/thread-status.svelte";
import NotificationRequest from "./notification-request.svelte";
import NotificationSentence from "./notification-sentence.svelte";
import NotificationSummary from "./notification-summary.svelte";
import type { FollowRequests } from "./requests.svelte.ts";
import { rowKind } from "./row.ts";
import { rowText } from "./row-text.ts";
import { summary } from "./summary.ts";
import { isUnread } from "./unread.svelte.ts";

type Props = {
    /** The key of the group, which is read from the store so the row updates live. */
    groupKey: string;
    /**
     * The marker the list last took a snapshot of, which the unread highlight is measured by.
     * Nothing is unread until it is known.
     */
    marker: { readonly id: string | undefined } | undefined;
    /** Shows a post as a row with its words, as in the side panel, not in full. */
    compact?: boolean;
    /** Answers the follow requests. */
    requests: FollowRequests;
    /** Gets the first page of the accounts of a group. */
    loadAccounts: (groupKey: string) => Promise<Page<Account>>;
    /** Called after a follow request in the row is answered, in place of focusing its outcome. */
    onanswered?: () => void;
};

let { groupKey, marker, compact = false, requests, loadAccounts, onanswered }: Props = $props();

const app = useApp();

const group = $derived(app.store?.group(groupKey));
const status = $derived(
    group?.status_id === undefined ? undefined : app.store?.status(group.status_id),
);
const parent = $derived(
    status?.in_reply_to_id ? app.store?.status(status.in_reply_to_id) : undefined,
);
const viewerId = $derived(app.session.currentId ?? "");
const person = (accountId: string): Person =>
    personOf(accountId, app.store?.account(accountId), app.store?.avatarAccount(accountId));

// A live reply doesn't bring the viewer's post it answers, which a compact row shows.
$effect(() => {
    const replies = group?.type === "mention" && status?.in_reply_to_account_id === viewerId;
    if (compact && replies && status?.in_reply_to_id) app.lookup?.want(status.in_reply_to_id);
});
</script>

{#if group !== undefined}
    {@const kind = rowKind(group.type)}
    {@const post = kind === "status" && !compact}
    {@const { actor, action, icon } = summary(group, status, viewerId)}
    {@const unread = marker !== undefined && isUnread(group, marker.id)}

    <div
    class="notification"
    class:notification--post={post}
    class:notification--unread={unread}
>
        {#if post}
            <NotificationSentence
                who={actor === undefined ? undefined : person(actor)}
                {action}
                {unread}
            />
            {#if status !== undefined}
                <ThreadStatus {status} />
            {/if}
        {:else}
            {@const text = rowText({ group, status, parent, viewerId })}
            {#if kind !== "request"}
                <NotificationSummary
                    {group}
                    {status}
                    {text}
                    {icon}
                    {person}
                    {unread}
                    {loadAccounts}
                />
            {:else if text.lead !== undefined}
                <NotificationRequest
                    who={person(text.lead)}
                    what={text.action}
                    {icon}
                    {unread}
                    domain={domainOf(app)}
                    {requests}
                    {onanswered}
                    at={group.latest_page_notification_at}
                />
            {/if}
        {/if}
    </div>
{/if}

<style>
@layer components {
    .notification {
        position: relative;

        /* The unread dot in the margin, level with the middle of the avatar. */
        &::before {
            content: "";
            position: absolute;
            inset-block-start: calc(var(--space-2) + (var(--size-avatar) - var(--space-2)) / 2);
            inset-inline-start: calc((var(--post-inset) - var(--space-2)) / 2);
            width: var(--space-2);
            height: var(--space-2);
            border-radius: var(--radius-pill);
            background: var(--accent-line);
            opacity: 0;
            pointer-events: none;
            /* Only a dot that goes fades, so one on a new row is there from the start. */
            transition: opacity var(--duration-exit) var(--ease-out);
        }

        /* Level with the line above the post. */
        &.notification--post::before {
            inset-block-start: calc(var(--space-3) + var(--space-1) + var(--space-0));
        }

        /* A row with only a message is centred, and so is its dot. */
        &:has(:global(.notification-row--message))::before {
            inset-block-start: calc(50% - var(--space-2) / 2);
        }

        &.notification--unread::before {
            opacity: 1;
            transition: none;
        }

        @media (forced-colors: active) {
            &::before {
                background: CanvasText;
            }
        }
    }
}
</style>
