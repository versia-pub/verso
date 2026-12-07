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
};

let { account, domain, instanceIcon, url, createdAt, now, nameId }: Props = $props();

const name = $derived(account.display_name || account.username);
const handle = $derived(splitAcct(account.acct, domain));
</script>

<header class="status-header">
    <span id={nameId}
        class="status-header__name"
        title={name}><EmojiText text={name} emojis={account.emojis} /></span>
    <span class="status-header__handle" title="@{handle.user}@{handle.domain}">@{handle.user}</span>
    <span class="status-header__domain" title="@{handle.user}@{handle.domain}">
        {#if instanceIcon !== undefined && !account.acct.includes("@")}
            <img class="status-header__icon" src={instanceIcon} alt="" />
        {/if}
        <span class="status-header__domain-text">{handle.domain}</span>
    </span>
    <a class="status-header__link" href={url} aria-label={postedLabel(createdAt, now)}>
        <time datetime={createdAt} title={fullTime(createdAt)}>{relativeTime(createdAt, now)}</time>
    </a>
</header>

<style>
@layer components {
    .status-header {
        display: flex;
        align-items: center;
        gap: 0.375rem;
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .status-header__name {
        flex: 0 100 auto;
        min-width: 0;
        overflow: hidden;
        color: var(--text);
        font-family: var(--font-display);
        font-size: var(--text-base);
        font-weight: 600;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .status-header__handle,
    .status-header__domain {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    /* Never shrinks, so the name gives way first; only a long handle is cut. */
    .status-header__handle {
        flex: none;
        max-width: 12ch;
    }

    /* Like the handle, only a long domain is cut. */
    .status-header__domain {
        display: flex;
        flex: none;
        max-width: 14ch;
        align-items: center;
        gap: 0.25rem;
        padding: 1px 0.375rem;
        border-radius: var(--radius-xs);
        background: var(--soft);
        font-size: var(--text-xs);
        font-weight: 600;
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
