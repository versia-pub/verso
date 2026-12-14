<script lang="ts">
import type { Account } from "../../api/mod.ts";
import EmojiText from "./emoji-text.svelte";
import { splitAcct } from "./handle.ts";
import { fullTime, postedLabel, relativeTime } from "./time.ts";

type Props = {
    account: Account;
    /** The instance's domain, for a local account. */
    domain: string;
    /** The instance's icon, shown beside the domain of a local account. */
    instanceIcon?: string;
    /** The status's web page. */
    url: string;
    /** When the status was posted. */
    createdAt: string;
    now: Date;
    /** The id of the author's name, for what is named by the author. */
    nameId: string;
    /** Puts the name over the handle and leaves the time to the line under the post. */
    stacked?: boolean;
};

let { account, domain, instanceIcon, url, createdAt, now, nameId, stacked = false }: Props =
    $props();

const name = $derived(account.display_name || account.username);
const handle = $derived(splitAcct(account.acct, domain));
</script>

<header class="status-header" class:status-header--stacked={stacked}>
    <a id={nameId}
        class="status-header__name"
        class:status-header__name--stacked={stacked}
        href="/@{account.acct}"
        title={name}><EmojiText text={name} emojis={account.emojis} /></a>
    <span class="status-header__handle"
        class:status-header__handle--stacked={stacked}
        title="@{handle.user}@{handle.domain}">@{handle.user}</span>
    <span class="status-header__domain"
        class:status-header__domain--stacked={stacked}
        title="@{handle.user}@{handle.domain}">
        {#if instanceIcon !== undefined && !account.acct.includes("@")}
            <img class="status-header__icon" src={instanceIcon} alt="" />
        {/if}
        <span class="status-header__domain-text">{handle.domain}</span>
    </span>
    {#if !stacked}
        <a class="status-header__link" href={url} aria-label={postedLabel(createdAt, now)}>
            <time datetime={createdAt} title={fullTime(createdAt)}>{relativeTime(createdAt, now)}</time>
        </a>
    {/if}
</header>

<style>
@layer components {
    .status-header {
        display: flex;
        align-items: center;
        gap: 0.375rem;
        color: var(--muted);
        font-size: var(--text-meta);

        /* The name takes a line of its own, with the handle and domain under it. */
        &.status-header--stacked {
            flex-wrap: wrap;
            row-gap: 0;
        }
    }

    /* Shrinks first, but not below 8ch or its own width if that is less: the automatic minimum of a
       clipped item is the smaller of its content and its width. */
    .status-header__name {
        flex: 0 10000 max-content;
        width: 8ch;
        overflow: clip;
        color: var(--text);
        font-family: var(--font-display);
        font-size: var(--text-base);
        font-weight: 600;
        text-overflow: ellipsis;
        text-decoration: none;
        white-space: nowrap;

        &:hover,
        &:focus-visible {
            text-decoration: underline;
        }

        /* The author in full: the name wraps, even where it has no spaces. */
        &.status-header__name--stacked {
            flex-basis: 100%;
            width: auto;
            min-width: 0;
            overflow: visible;
            font-size: var(--text-xl);
            overflow-wrap: anywhere;
            white-space: normal;
        }
    }

    .status-header__handle,
    .status-header__domain {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    /* After the name is at its least, the handle shrinks, to 3ch, before the domain. */
    .status-header__handle {
        flex: 0 100 auto;
        min-width: 3ch;
        max-width: 12ch;

        &.status-header__handle--stacked {
            min-width: 0;
            max-width: none;
            overflow-wrap: anywhere;
            white-space: normal;
        }
    }

    /* Like the handle, only a long domain is cut, and last. */
    .status-header__domain {
        display: flex;
        flex: 0 1 auto;
        min-width: 3ch;
        max-width: 14ch;
        align-items: center;
        gap: 0.25rem;
        padding: 1px 0.375rem;
        border-radius: var(--radius-xs);
        background: var(--soft);
        font-size: var(--text-xs);
        font-weight: 600;

        &.status-header__domain--stacked {
            min-width: 0;
            max-width: none;
            overflow-wrap: anywhere;
            white-space: normal;
        }
    }

    .status-header__domain-text {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    .status-header__icon {
        flex: none;
        width: 12px;
        height: 12px;
        border-radius: 3px;
        object-fit: cover;
    }

    .status-header__link {
        position: relative;
        flex: none;
        margin-inline-start: auto;
        color: var(--muted);
        font-size: var(--text-sm);
        font-weight: 500;
        text-decoration: none;
        white-space: nowrap;

        &:hover,
        &:focus-visible {
            text-decoration: underline;
        }

        /* A 44px target around the short time. */
        &::after {
            content: "";
            position: absolute;
            inset: calc((var(--size-target) - 100%) / -2);
        }
    }
}
</style>
