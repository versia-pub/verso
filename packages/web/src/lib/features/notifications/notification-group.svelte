<script lang="ts">
import type { Account } from "../../api/mod.ts";
import type { Page } from "../../load/paged-list.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import { domainOf } from "../status/app-status.ts";
import ThreadStatus from "../status/thread-status.svelte";
import NotificationRequest from "./notification-request.svelte";
import NotificationSentence from "./notification-sentence.svelte";
import NotificationSummary from "./notification-summary.svelte";
import type { FollowRequests } from "./requests.ts";
import { type Person, personOf, rowKind, typeIcon } from "./row.ts";
import { repliesToViewer, summary } from "./summary.ts";
import { isUnread } from "./unread.ts";

type Props = {
    /** The key of the group, which is read from the store so the row updates live. */
    groupKey: string;
    /** What the ages are measured against. */
    now: Date;
    /**
     * The marker the list last took a snapshot of, which the unread highlight is measured by.
     * Nothing is unread until it is known.
     */
    marker: { readonly id: string | undefined } | undefined;
    /** Shows a post as a line, the start of its text and its actions, not in full. */
    compact?: boolean;
    /** Answers the follow requests. */
    requests: FollowRequests;
    /** Gets the first page of the accounts of a group. */
    loadAccounts: (groupKey: string) => Promise<Page<Account>>;
    /** Called after a follow request in the row is answered, in place of focusing its outcome. */
    onanswered?: () => void;
};

let { groupKey, now, marker, compact = false, requests, loadAccounts, onanswered }: Props =
    $props();

const app = useApp();

const group = $derived(app.store?.group(groupKey));
const status = $derived(
    group?.status_id === undefined ? undefined : app.store?.status(group.status_id),
);
const viewerId = $derived(app.session.currentId ?? "");
const person = (accountId: string): Person =>
    personOf(accountId, app.store?.account(accountId), app.store?.avatarAccount(accountId));
const toast = (message: string): void => app.toasts.show(message, "error");
</script>

{#if group !== undefined}
    {@const kind = rowKind(group.type)}
    {@const said = summary(group, status, viewerId)}
    {@const icon = typeIcon(group.type, repliesToViewer(status, viewerId))}
    {@const unread = marker !== undefined && isUnread(group, marker.id)}

    <div class="notification" class:notification--unread={unread}>
        {#if kind === "status" && !compact}
            <NotificationSentence {said} {person} {unread} above />
            {#if status !== undefined}
                <ThreadStatus {status} {now} />
            {/if}
        {:else if kind === "request"}
            {@const accountId = group.sample_account_ids.at(0)}
            {#if accountId !== undefined}
                <NotificationRequest
                    who={person(accountId)}
                    action={said.action}
                    {icon}
                    {unread}
                    domain={domainOf(app)}
                    {requests}
                    {toast}
                    {onanswered}
                    at={group.latest_page_notification_at}
                    {now}
                />
            {/if}
        {:else}
            <NotificationSummary
                {group}
                {status}
                {said}
                {icon}
                {person}
                {unread}
                post={kind === "status"}
                {now}
                {loadAccounts}
            />
        {/if}
    </div>
{/if}

<style>
@layer components {
    .notification {
        position: relative;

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
}
</style>
