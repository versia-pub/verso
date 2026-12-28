<script lang="ts">
import { useApp } from "../../ui/app-context.ts";
import Avatar from "../../ui/avatar.svelte";
import { avatarKey } from "../../ui/avatar-key.ts";
import Button from "../../ui/button.svelte";
import { keepFocus } from "../../ui/keep-focus.ts";
import PersonRow from "../../ui/person.svelte";
import type { Person } from "../../ui/person.ts";
import AccountHandle from "../../ui/status/account-handle.svelte";
import NotificationIcon from "./notification-icon.svelte";
import NotificationName from "./notification-name.svelte";
import NotificationTime from "./notification-time.svelte";
import type { FollowRequests } from "./requests.svelte.ts";
import type { IconKey } from "./summary.ts";

type Props = {
    /** The account asking to follow. */
    who: Person;
    /** What they did, like "asked to follow you". Not shown in the compact form. */
    action?: string;
    icon?: IconKey;
    /** Shows only the account, as a link, and the buttons. `unread` and `at` aren't shown. */
    compact?: boolean;
    /** Whether the row is unread, which a screen reader is told. */
    unread: boolean;
    /** The instance's domain, for the handle of a local account. */
    domain: string;
    requests: FollowRequests;
    /** Called after a successful answer, in place of focusing the outcome. */
    onanswered?: () => void;
    /** When it arrived, as an ISO time. No time is shown without it. */
    at?: string;
};

let {
    who,
    action,
    icon,
    compact = false,
    unread,
    domain,
    requests,
    onanswered,
    at,
}: Props = $props();

const app = useApp();

let outcomeText = $state<HTMLElement>();

const outcome = $derived(requests.outcome(who.id));
const announcement = $derived(
    outcome === undefined
        ? ""
        : `${outcome === "accepted" ? "Accepted" : "Declined"} the request from ${who.name}`,
);

const answer = (accept: boolean): void => {
    if (requests.pending(who.id)) return;

    // Read now, as a Retry can come once this row has gone.
    const held = requests;
    const { id } = who;
    const answered = onanswered;
    const send = async (): Promise<void> => {
        // A Retry of one answer, after the other one went through.
        if (held.outcome(id) !== undefined) return;

        await (accept ? held.accept(id) : held.decline(id));
        answered?.();
    };
    const what = accept ? "accept the request" : "decline the request";

    void app.toasts.act(send, { what, id });
};
</script>

<div class="notification-request">
    <div class="notification-request__body">
        <div class="notification-request__who">
            {#if compact}
                <PersonRow {who} {domain} link />
            {:else}
                <span class="notification-request__avatar">
                    <Avatar name={who.name} src={who.avatar}
                        data-avatar={who.href === undefined ? undefined : avatarKey(who.acct)} />
                    {#if icon !== undefined}
                        <NotificationIcon {icon} variant="badge" />
                    {/if}
                </span>
                <div class="notification-request__text">
                    <p class="notification-request__sentence">
                        {#if unread}<span class="visually-hidden">Unread: </span>{/if}
                        <NotificationName {who} />
                        {action}
                        {#if at !== undefined}{" "}<NotificationTime {at} />{/if}
                    </p>
                    {#if who.acct !== ""}
                        <AccountHandle acct={who.acct} {domain} />
                    {/if}
                </div>
            {/if}
        </div>
        {#if outcome === undefined}
            <div
                class="notification-request__actions"
                {@attach onanswered === undefined ? keepFocus(() => outcomeText) : undefined}
            >
                <Button
                    variant="soft"
                    aria-label="Accept follow request from {who.name}"
                    aria-disabled={requests.pending(who.id)}
                    onclick={() => answer(true)}
                >Accept</Button>
                <Button
                    variant="ghost"
                    aria-label="Decline follow request from {who.name}"
                    aria-disabled={requests.pending(who.id)}
                    onclick={() => answer(false)}
                >Decline</Button>
            </div>
        {:else}
            <p class="notification-request__outcome" tabindex="-1" bind:this={outcomeText}>
                {outcome === "accepted" ? "Accepted" : "Declined"}
            </p>
        {/if}
    </div>
    <span class="visually-hidden" role="status">{announcement}</span>
</div>

<style>
@layer components {
    /* The answer buttons sit beside the name only where the row is wide, not the viewport. */
    .notification-request {
        /* Where the text starts, which the buttons wrap under. */
        --notification-request-text: calc(var(--post-avatar) + var(--post-gap));

        container-type: inline-size;
        display: flex;
        gap: var(--post-gap);
        padding: var(--row-pad) var(--post-inset);
    }

    .notification-request__avatar {
        position: relative;
        display: flex;
        flex: none;
        height: fit-content;
    }

    .notification-request__body {
        display: grid;
        flex: 1;
        grid-template-columns: minmax(0, 1fr);
        justify-items: start;
        gap: var(--space-1);

        @container (inline-size >= 30rem) {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: var(--space-3);
        }
    }

    .notification-request__who {
        --size-avatar: var(--post-avatar);
        --cover-ring-offset: var(--focus-offset);

        /* Keeps the compact name's link off the buttons. */
        position: relative;
        display: flex;
        gap: var(--post-gap);
        min-width: 0;

        & :global(.cover-link::after) {
            inset-block: min(0px, calc((100% - var(--size-target)) / 2));
        }
    }

    .notification-request__text {
        display: grid;
        min-width: 0;
    }

    .notification-request__sentence {
        margin: 0;
        overflow-wrap: anywhere;
    }

    .notification-request__actions {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-3);
        margin-block-start: var(--space-2);
        margin-inline-start: var(--notification-request-text);

        @container (inline-size >= 30rem) {
            flex: none;
            margin-block-start: 0;
            margin-inline-start: 0;
        }
    }

    /* As tall as the buttons it replaces. */
    .notification-request__outcome {
        display: flex;
        align-items: center;
        min-height: var(--size-control);
        margin: var(--space-2) 0 0 var(--notification-request-text);
        border-radius: var(--radius-md);
        color: var(--muted);

        @container (inline-size >= 30rem) {
            flex: none;
            margin: 0;
        }
    }
}
</style>
