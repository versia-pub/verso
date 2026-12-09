<script lang="ts">
import Repeat from "@lucide/svelte/icons/repeat";
import type { HTMLAttributes } from "svelte/elements";
import type { Status, StatusReaction } from "../../api/mod.ts";
import Avatar from "../avatar.svelte";
import EmojiText from "./emoji-text.svelte";
import { replyLine } from "./labels.ts";
import { mediaHidden } from "./media.ts";
import { quotedStatus } from "./quote.ts";
import StatusActions from "./status-actions.svelte";
import StatusCard from "./status-card.svelte";
import StatusContent from "./status-content.svelte";
import StatusHeader from "./status-header.svelte";
import StatusMedia from "./status-media.svelte";
import StatusPoll from "./status-poll.svelte";
import StatusQuote from "./status-quote.svelte";
import StatusReactions from "./status-reactions.svelte";
import { quoteNotice } from "./thread.ts";

type Props = HTMLAttributes<HTMLElement> & {
    status: Status;
    /** The instance's domain, for the handle of a local account. */
    domain: string;
    /** The instance's icon, shown beside the domain of a local account. */
    instanceIcon?: string;
    /** What the age of the status is measured against. */
    now?: Date;
    /** Called when the viewer replies to it. The button is off without it. */
    onreply?: () => void;
    /** Called when the viewer favourites or unfavourites it. The button is off without it. */
    onfavourite?: () => void;
    /** Called when the viewer boosts or unboosts it. The button is off without it. */
    onboost?: () => void;
    /** Called when the viewer bookmarks or unbookmarks it. The button is off without it. */
    onbookmark?: () => void;
    /** Called when the viewer adds or removes a reaction. The buttons are off without it. */
    onreact?: (reaction: StatusReaction) => void;
    /** The signed-in account's id, so the viewer's own boost reads "You boosted". */
    viewerId?: string;
};

let {
    status,
    domain,
    instanceIcon,
    now = new Date(),
    onreply,
    onfavourite,
    onboost,
    onbookmark,
    onreact,
    viewerId,
    ...rest
}: Props = $props();

const id = $props.id();
const nameId = `${id}-name`;
const shown = $derived(status.reblog ?? status);
const quoted = $derived(quotedStatus(shown.quote));
const notice = $derived(quoteNotice(shown.quote));
const booster = $derived(status.reblog === null ? undefined : status.account);
</script>

<article {...rest} class="status" aria-labelledby={nameId}>
    {#if booster !== undefined}
        <p class="status__boost">
            <Repeat size={16} aria-hidden="true" />
            <span>
                {#if booster.id === viewerId}
                    You boosted
                {:else}
                    <EmojiText
                        text={booster.display_name || booster.username}
                        emojis={booster.emojis}
                    /> boosted
                {/if}
            </span>
        </p>
    {/if}

    <div class="status__layout" class:status__layout--boost={booster !== undefined}>
        <Avatar
            name={shown.account.display_name || shown.account.username}
            src={shown.account.avatar_static}
        />
        <div class="status__main">
            <StatusHeader
                account={shown.account}
                {domain}
                {instanceIcon}
                url={shown.url}
                createdAt={shown.created_at}
                {now}
                {nameId}
            />
            {#if shown.in_reply_to_account_id !== null}
                <p class="status__reply">
                    {replyLine(shown.mentions, shown.in_reply_to_account_id, domain)}
                </p>
            {/if}
            <StatusContent status={shown}>
                <StatusMedia
                    items={shown.media_attachments}
                    sensitive={mediaHidden(shown.sensitive, shown.spoiler_text)}
                    href={shown.url}
                />
                {#if shown.poll !== null}
                    <StatusPoll poll={shown.poll} {now} />
                {/if}
                {#if notice !== null}
                    <p class="status__quote-notice">{notice}</p>
                {:else if quoted !== null}
                    <StatusQuote status={quoted} {domain} {now} />
                {/if}
                {#if shown.card !== null && shown.media_attachments.length === 0 && quoted === null && notice === null}
                    <StatusCard card={shown.card} />
                {/if}
            </StatusContent>
            <StatusReactions reactions={shown.reactions ?? []} {onreact} />
            <StatusActions status={shown} {onreply} {onfavourite} {onboost} {onbookmark} />
        </div>
    </div>
</article>

<style>
@layer components {
    .status {
        --status-inset: var(--post-inset);
        --status-gap: var(--post-gap);
        --status-avatar: var(--post-avatar);
        --size-avatar: var(--status-avatar);

        @media (width < 43.75em) {
            --status-inset: 1rem;
            --status-avatar: 40px;
        }
    }

    .status__boost {
        display: flex;
        align-items: first baseline;
        gap: var(--space-2);
        margin: 0;
        padding: var(--space-3) var(--status-inset) 0
            calc(var(--status-inset) + var(--status-avatar) + var(--status-gap));
        color: var(--muted);
        font-size: var(--text-sm);
        font-weight: 600;
        overflow-wrap: anywhere;
    }

    .status__layout {
        display: flex;
        gap: var(--status-gap);
        padding: var(--space-4) var(--status-inset) var(--space-2);

        &.status__layout--boost {
            padding-block-start: var(--space-2);
        }
    }

    .status__main {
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
