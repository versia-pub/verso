<script lang="ts">
import type { Account } from "../../api/mod.ts";
import EmojiText from "./emoji-text.svelte";
import { splitAcct } from "./handle.ts";
import { fullTime, postedLabel, relativeTime } from "./time.ts";

type Props = {
    account: Account;
    /** The instance's domain, for a local account. */
    domain: string;
    /** The status's web page. */
    url: string;
    /** When the status was posted. */
    createdAt: string;
    now: Date;
    /** The id of the author's name, for what is named by the author. */
    nameId: string;
};

let { account, domain, url, createdAt, now, nameId }: Props = $props();

const name = $derived(account.display_name || account.username);
const handle = $derived(splitAcct(account.acct, domain));
</script>

<header class="status-header">
    <span id={nameId}
        class="status-header__name"><EmojiText text={name} emojis={account.emojis} /></span>
    <span class="status-header__handle">@{handle.user}</span>
    <span class="status-header__domain">{handle.domain}</span>
    <span aria-hidden="true">·</span>
    <a class="status-header__link" href={url} aria-label={postedLabel(createdAt, now)}>
        <time datetime={createdAt} title={fullTime(createdAt)}>{relativeTime(createdAt, now)}</time>
    </a>
</header>

<style>
@layer components {
    .status-header {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.375rem;
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .status-header__name {
        color: var(--text);
        font-family: var(--font-display);
        font-size: var(--text-base);
        font-weight: 600;
        overflow-wrap: anywhere;
    }

    .status-header__handle {
        overflow-wrap: anywhere;
    }

    .status-header__domain {
        padding: 1px 0.375rem;
        border-radius: var(--radius-xs);
        background: var(--soft);
        font-size: var(--text-xs);
        font-weight: 600;
        overflow-wrap: anywhere;
    }

    .status-header__link {
        color: var(--muted);
        font-variant-numeric: tabular-nums;
        font-weight: 400;
    }
}
</style>
