<script lang="ts">
import Pin from "@lucide/svelte/icons/pin";
import { goto } from "$app/navigation";
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import type { Status, StatusReaction } from "../../api/mod.ts";
import Avatar from "../avatar.svelte";
import { avatarKey } from "../avatar-key.ts";
import { replyLine } from "./labels.ts";
import { mediaHidden } from "./media.ts";
import { nameOf } from "./name.ts";
import { postPath } from "./post-path.ts";
import { keepRowFocus } from "../keep-focus.ts";
import { menuOnRightClick, popoverOpen, readTap, tapOpens, tapTarget } from "./tap.ts";
import { quotedStatus } from "./quote.ts";
import StatusActions from "./status-actions.svelte";
import StatusBoost from "./status-boost.svelte";
import StatusCard from "./status-card.svelte";
import StatusFocalMeta from "./status-focal-meta.svelte";
import StatusContent from "./status-content.svelte";
import StatusHeader from "./status-header.svelte";
import StatusLine from "./status-line.svelte";
import StatusMedia from "./status-media.svelte";
import StatusPoll from "./status-poll.svelte";
import StatusQuote from "./status-quote.svelte";
import StatusReactions from "./status-reactions.svelte";
import { quoteNotice } from "./thread.ts";

type Props = HTMLAttributes<HTMLElement> & {
    status: Status;
    /** The instance's domain, for the handle of a local account. */
    domain: string;
    /** Called when the viewer replies to it. The button is off without it. */
    onreply?: () => void;
    /** Called when the viewer favourites or unfavourites it. The button is off without it. */
    onfavourite?: () => void;
    /** Called when the viewer boosts or unboosts it. The button is off without it. */
    onboost?: () => void;
    /** Called when the viewer quotes it. Without it there is no button. */
    onquote?: () => void;
    /** Called when the viewer bookmarks or unbookmarks it. The button is off without it. */
    onbookmark?: () => void;
    /** Called when the viewer adds or removes a reaction. Without it none can be pressed. */
    onreact?: (reaction: StatusReaction) => void;
    /** The content of the React button's popover. Without it there is no button. */
    reactionPicker?: Snippet;
    /** Called to show its edit history. Without it an edit has no button. */
    onhistory?: () => void;
    /** Called when the viewer votes in its poll. Without it the poll only shows its results. */
    onvote?: (choices: readonly number[]) => Promise<void>;
    /** The signed-in account's id, so the viewer's own boost reads "You boosted". */
    viewerId?: string;
    /** Whether the boost line is shown, for a boost. Off when the caller shows it above. */
    boostLine?: boolean;
    /** Whether a line says it is pinned to its author's profile. A boost has no such line. */
    pinned?: boolean;
    /** Whether a line runs up from the avatar to the status above. */
    joinAbove?: boolean;
    /** Whether a line runs down from the avatar to the status below. */
    joinBelow?: boolean;
    /** Whether the status it replies to can't be shown, which its reply line says. */
    parentGone?: boolean;
    /** Whether it is the post its page is about, shown larger with its time, audience and quotes. */
    focal?: boolean;
    /** Whether the reply line shows to sighted readers; a screen reader always hears it. */
    replyShown?: boolean;
    /** Shown in place of the actions. With it the status has no page yet, so nothing opens one. */
    footer?: Snippet;
    /** The content of its ⋯ menu, which right-click opens too. Without it there is neither. */
    menu?: Snippet;
};

let {
    status,
    domain,
    onreply,
    onfavourite,
    onboost,
    onquote,
    onbookmark,
    onreact,
    reactionPicker,
    onhistory,
    onvote,
    viewerId,
    boostLine = true,
    pinned = false,
    joinAbove = false,
    joinBelow = false,
    parentGone = false,
    focal = false,
    replyShown = true,
    footer,
    menu,
    ...rest
}: Props = $props();

const id = $props.id();
const nameId = `${id}-name`;
const shown = $derived(status.reblog ?? status);
const quoted = $derived(quotedStatus(shown.quote));
const notice = $derived(quoteNotice(shown.quote));
const boostedBy = $derived(status.reblog === null || !boostLine ? undefined : status.account);
const page = $derived(footer === undefined ? postPath(shown) : undefined);
const tappable = $derived(!focal && page !== undefined);
// A row the thread line runs on from keeps everything beside its avatar.
const layout = $derived(focal ? "focal" : joinBelow ? "row" : "stacked");
const hasMenu = $derived(menu !== undefined && footer === undefined);

let actions = $state<StatusActions>();

const openMenu = (x: number, y: number): void => actions?.openAt(x, y);

let dismissing = false;

const press = (): void => {
    dismissing = popoverOpen(document);
};

const open = (event: MouseEvent & { currentTarget: HTMLElement }): void => {
    if (!tapOpens({ ...readTap(event, event.currentTarget), dismissing })) return;

    const target = tapTarget(event);
    if (target === "tab") globalThis.open(postPath(shown), "_blank", "noopener");
    else if (target === "here") void goto(postPath(shown));
};
</script>

<!-- The time link in the header is the way in for a keyboard and a screen reader. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<article
    {...rest}
    class="status"
    class:status--focal={focal}
    class:status--tappable={tappable}
    aria-labelledby={nameId}
    onpointerdown={tappable ? press : undefined}
    onclick={tappable ? open : undefined}
    {@attach keepRowFocus}
    {@attach menuOnRightClick(hasMenu ? openMenu : undefined)}
>
    {#if boostedBy !== undefined}
        <StatusBoost booster={boostedBy} {viewerId} />
    {:else if pinned}
        <StatusLine icon={Pin}>Pinned</StatusLine>
    {/if}

    <div
        class="status__layout"
        data-post={shown.id}
        class:status__layout--boost={boostedBy !== undefined || pinned}
        class:status__layout--focal={focal}
        class:status__layout--wide={layout !== "row"}
        class:status__layout--join-above={joinAbove}
        class:status__layout--join-below={joinBelow}
    >
        <!-- The name links to the profile too, which is the way for a keyboard and a screen reader. -->
        <a class="status__avatar" href="/@{shown.account.acct}" tabindex="-1" aria-hidden="true">
            <Avatar
                name={nameOf(shown.account)}
                src={shown.account.avatar_static}
                data-avatar={avatarKey(shown.account.acct)}
            />
        </a>
        <div class="status__main">
            <StatusHeader
                account={shown.account}
                {domain}
                url={page}
                createdAt={shown.created_at}
                visibility={shown.visibility}
                editedAt={shown.edited_at}
                {onhistory}
                {nameId}
                {layout}
            />
            {#if shown.in_reply_to_account_id !== null || parentGone}
                <!-- The line up to the post it replies to says so already, but only by sight. -->
                <p
                    class="status__reply"
                    class:visually-hidden={(joinAbove || !replyShown) && !parentGone}
                >
                    {replyLine(shown.mentions, shown.in_reply_to_account_id, parentGone)}
                </p>
            {/if}
            <StatusContent status={shown}>
                <StatusMedia
                    id={shown.id}
                    items={shown.media_attachments}
                    sensitive={mediaHidden(shown.sensitive, shown.spoiler_text)}
                    href={page}
                />
                {#if shown.poll !== null}
                    <StatusPoll poll={shown.poll} {onvote} />
                {/if}
                {#if notice !== null}
                    <p class="status__quote-notice">{notice}</p>
                {:else if quoted !== null}
                    <StatusQuote status={quoted} {domain} />
                {/if}
                {#if shown.card !== null && shown.media_attachments.length === 0 && quoted === null && notice === null}
                    <StatusCard card={shown.card} />
                {/if}
            </StatusContent>
            <StatusReactions
                reactions={shown.reactions}
                {onreact}
                focusFallback={() => actions?.reactButton()}
            />
            {#if focal}
                <StatusFocalMeta status={shown} {onhistory} />
            {/if}
            {#if footer !== undefined}
                {@render footer()}
            {:else}
                <StatusActions
                    bind:this={actions}
                    status={shown}
                    {menu}
                    {onreply}
                    {onfavourite}
                    {onboost}
                    {onquote}
                    {onbookmark}
                    {reactionPicker}
                />
            {/if}
        </div>
    </div>
</article>

<style>
@layer components {
    .status {
        --size-avatar: var(--post-avatar);
    }

    @media (hover: none) {
        /* `:active` reaches the card from a pressed control inside it too. Matches `tap.ts`. */
        .status--tappable:active:not(:has(:is(a, button, input, label, form, summary, video, audio, [popover], [role="button"], [role="menuitem"], [role="switch"], [role="checkbox"], [role="option"], .status-media, .status-quote):active)) {
            background: var(--soft);
        }
    }

    .status__layout {
        --status-pad-top: var(--space-4);
        /* Keeps the line off the avatar it joins. */
        --status-line-gap: var(--space-1);

        position: relative;
        display: flex;
        gap: var(--post-gap);
        padding: var(--status-pad-top) var(--post-inset) var(--space-2);

        &.status__layout--boost {
            --status-pad-top: var(--space-2);
        }

        /* A 2px line centred under the avatar, which continues in the layout it joins. */
        &.status__layout--join-above::before,
        &.status__layout--join-below::after {
            content: "";
            position: absolute;
            inset-inline-start: calc(var(--post-inset) + var(--post-avatar) / 2 - 1px);
            width: 2px;
            background: var(--border);
        }

        &.status__layout--join-above::before {
            inset-block: 0 auto;
            height: calc(var(--status-pad-top) - var(--status-line-gap));
        }

        &.status__layout--join-below::after {
            inset-block: calc(var(--status-pad-top) + var(--post-avatar) + var(--status-line-gap))
                0;
        }
    }

    /* At the top of the row even beside a taller header, as the line from above ends there. */
    .status__avatar {
        display: flex;
        flex: none;
        align-self: flex-start;
    }

    /* The header sits beside the avatar and everything else spans the full width under them. */
    .status__layout--wide {
        display: grid;
        grid-template-columns: auto minmax(0, 1fr);
        column-gap: var(--post-gap);
        row-gap: var(--space-1);
    }

    .status__layout--focal {
        row-gap: var(--space-2);
        --status-text: var(--post-focal-text);
    }

    .status__layout--wide > .status__main {
        display: contents;
    }

    .status__layout--wide > .status__main > :global(:not(.status-header)) {
        grid-column: 1 / -1;
    }

    .status__layout--wide > .status__main > :global(.status-header) {
        align-self: center;
    }

    /* A row's header wraps by this width. A wide layout's has no box, so no container. */
    .status__main {
        container-type: inline-size;
        display: grid;
        flex: 1;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-1);
        min-width: 0;
    }

    .status__quote-notice {
        margin: 0;
        padding: var(--space-3);
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .status__reply {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-sm);
        overflow-wrap: anywhere;
    }
}
</style>
