<script lang="ts">
import { useApp } from "../../ui/app-context.ts";
import Avatar from "../../ui/avatar.svelte";
import { avatarKey } from "../../ui/avatar-key.ts";
import Button from "../../ui/button.svelte";
import { keepFocus } from "../../ui/keep-focus.ts";
import EmojiText from "../../ui/status/emoji-text.svelte";
import { handleOf } from "../../ui/status/handle.ts";
import NotificationIcon from "./notification-icon.svelte";
import NotificationTime from "./notification-time.svelte";
import type { FollowRequests } from "./requests.ts";
import type { IconKey, Person } from "./row.ts";

type Props = {
    /** The account asking to follow. */
    who: Person;
    /** What they did, like "asked to follow you". Not shown in the compact form. */
    action?: string;
    icon?: IconKey;
    /** Shows only the account and the buttons, without the badge or the sentence. */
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

const answer = async (accept: boolean): Promise<void> => {
    if (requests.pending(who.id)) return;

    const ok = await app.toasts.act(
        accept ? requests.accept(who.id) : requests.decline(who.id),
        accept ? "Couldn't accept the request." : "Couldn't decline the request.",
    );

    if (ok) onanswered?.();
};
</script>

<div class="notification-request">
    <div class="notification-request__body">
        <div class="notification-request__who">
            <span class="notification-request__avatar">
                <Avatar name={who.name} src={who.avatar}
                    data-avatar={who.url === undefined || who.acct === "" ? undefined : avatarKey(who.acct)} />
                {#if !compact && icon !== undefined}
                    <span class="notification-request__badge">
                        <NotificationIcon {icon} variant="badge" />
                    </span>
                {/if}
            </span>
            <div class="notification-request__text">
                <p class="notification-request__sentence"
                    class:notification-request__sentence--name={compact}>
                    {#if unread}<span class="visually-hidden">Unread: </span>{/if}
                    {#if who.url === undefined}
                        <b><EmojiText text={who.name} emojis={who.emojis} /></b>
                    {:else}
                        <a href={who.url}><EmojiText text={who.name} emojis={who.emojis} /></a>
                    {/if}
                    {#if !compact}{action}{/if}
                    {#if at !== undefined}{" "}<NotificationTime {at} />{/if}
                </p>
                {#if who.acct !== ""}
                    <p class="notification-request__handle">{handleOf(who.acct, domain)}</p>
                {/if}
            </div>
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
                    onclick={() => void answer(true)}
                >Accept</Button>
                <Button
                    variant="ghost"
                    aria-label="Decline follow request from {who.name}"
                    aria-disabled={requests.pending(who.id)}
                    onclick={() => void answer(false)}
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
        padding: 0.875rem var(--post-inset);
    }

    .notification-request__avatar {
        --size-avatar: var(--post-avatar);

        position: relative;
        display: flex;
        flex: none;
        height: fit-content;
    }

    .notification-request__badge {
        position: absolute;
        inset-block-end: -6px;
        inset-inline-end: -6px;
        display: flex;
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
        display: flex;
        gap: var(--post-gap);
        flex: 1;
        min-width: 0;
    }

    .notification-request__text {
        display: grid;
        min-width: 0;
    }

    .notification-request__sentence,
    .notification-request__handle {
        margin: 0;
        overflow-wrap: anywhere;
    }

    .notification-request__sentence a {
        color: var(--text);
        text-decoration: none;

        &:hover,
        &:focus-visible {
            text-decoration: underline;
        }
    }

    .notification-request__sentence b {
        font-weight: 600;
    }

    /* Only a name that stands alone takes the display font, not one in a sentence. */
    .notification-request__sentence--name :is(a, b) {
        color: var(--text);
        font-family: var(--font-display);
        font-weight: 600;
    }

    .notification-request__handle {
        color: var(--muted);
        font-size: var(--text-meta);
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
        min-height: var(--size-target);
        margin: var(--space-2) 0 0 var(--notification-request-text);
        border-radius: var(--radius-md);
        color: var(--muted);
        font-weight: 600;

        @container (inline-size >= 30rem) {
            flex: none;
            margin: 0;
        }
    }
}
</style>
