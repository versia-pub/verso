<script lang="ts">
import { clock } from "../clock.svelte.ts";
import type { Account, Visibility } from "../../api/mod.ts";
import Chip from "../chip.svelte";
import EmojiText from "./emoji-text.svelte";
import { splitAcct } from "./handle.ts";
import { nameOf } from "./name.ts";
import RelativeTime from "./relative-time.svelte";
import { postedLabel } from "./time.ts";
import VisibilityMarker from "./visibility-marker.svelte";

type Props = {
    account: Account;
    /** The instance's domain, for a local account. */
    domain: string;
    /** The path of the status's page in the app, when it has one. */
    url?: string;
    /** When the status was posted. */
    createdAt: string;
    /** Who can see the status, shown beside the time unless it is public. */
    visibility: Visibility;
    /** The id of the author's name, for what is named by the author. */
    nameId: string;
    /** Puts the name over the handle and leaves the time to the line under the post. */
    stacked?: boolean;
};

let { account, domain, url, createdAt, visibility, nameId, stacked = false }: Props = $props();

const name = $derived(nameOf(account));
const handle = $derived(splitAcct(account.acct, domain));
const remote = $derived(account.acct.includes("@"));
const marked = $derived(!stacked && visibility !== "public");
</script>

<header
    class="status-header"
    class:status-header--stacked={stacked}
    class:status-header--marked={marked}
>
    <a id={nameId}
        class="status-header__name"
        class:status-header__name--stacked={stacked}
        href="/@{account.acct}"
        title={name}><EmojiText text={name} emojis={account.emojis} /></a>
    <span class="status-header__handle"
        class:status-header__handle--stacked={stacked}
        title="@{handle.user}@{handle.domain}">@{handle.user}</span>
    {#if remote}
        <Chip class={["status-header__domain", stacked && "status-header__domain--stacked"]}
            title="@{handle.user}@{handle.domain}">
            <span class="status-header__domain-text">{handle.domain}</span>
        </Chip>
    {/if}
    {#if !stacked}
        <span class="status-header__end">
            <VisibilityMarker {visibility} />
            <svelte:element
                this={url === undefined ? "span" : "a"}
                class="status-header__link"
                href={url}
                aria-label={url === undefined ? undefined : postedLabel(createdAt, clock.now)}
            >
                <RelativeTime at={createdAt} />
            </svelte:element>
        </span>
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

        /* Less than an 8ch name (5.5rem), a 3ch domain (1.75), the gaps (1.125) and a date (5.25):
           the name takes a line of its own. A focal post has no container, so it never matches. */
        @container (width < 13.625rem) {
            flex-wrap: wrap;
            row-gap: 0;
        }

        /* The icon and its gap add 1.5rem, so the name gives way down to 3.5ch (2.4rem). */
        &.status-header--marked .status-header__name {
            width: 3.5ch;
        }
    }

    /* Shrinks last, after the handle and the domain, but not below 8ch or its own width if that is
       less: the automatic minimum of a clipped item is the smaller of its content and its width. */
    .status-header__name {
        flex: 0 1 max-content;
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

        @container (width < 13.625rem) {
            flex-basis: 100%;
            min-width: 0;
        }

        /* The author in full: the name wraps, even where it has no spaces. */
        &.status-header__name--stacked {
            flex-basis: 100%;
            width: auto;
            min-width: 0;
            overflow: visible;
            font-size: var(--text-xl);
            overflow-wrap: anywhere;
            text-wrap: balance;
            white-space: normal;
        }
    }

    .status-header__handle,
    .status-header :global(.status-header__domain) {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    /* Shrinks first, to nothing, ahead of the domain and the name. */
    .status-header__handle {
        flex: 0 10000 auto;
        min-width: 0;

        /* Basis 0, so a long one doesn't ask for a line before it shrinks. */
        @container (width < 13.625rem) {
            flex: 1 1 0;
            max-width: max-content;
        }

        &.status-header__handle--stacked {
            min-width: 0;
            overflow-wrap: anywhere;
            white-space: normal;
        }
    }

    /* Shrinks after the handle, to 3ch, and before the name. */
    .status-header :global(.status-header__domain) {
        flex: 0 100 auto;
        /* 3ch plus part of the padding, so a clipped domain still shows some text. */
        min-width: calc(3ch + 0.25rem);
        max-width: calc(14ch + 0.25rem);

        /* As the handle, so the two share what the time leaves. */
        @container (width < 13.625rem) {
            flex: 1 1 0;
            max-width: max-content;
        }
    }

    .status-header :global(.status-header__domain.status-header__domain--stacked) {
        min-width: 0;
        max-width: none;
        overflow-wrap: anywhere;
        white-space: normal;
    }

    .status-header__domain-text {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
    }

    /* The icon and the time, which stay together. */
    .status-header__end {
        display: flex;
        flex: none;
        align-items: center;
        gap: var(--space-2);
        margin-inline-start: auto;

        /* A date too long to share the line takes the next one, and wraps if wider than the row. */
        @container (width < 13.625rem) {
            max-width: 100%;
        }
    }

    .status-header__link {
        position: relative;
        min-width: 0;
        /* The underline's colour, and a line no taller than the time's. */
        color: var(--muted);
        font-size: var(--text-sm);
        text-decoration: none;

        @container (width < 13.625rem) {
            text-align: end;

            & :global(.relative-time) {
                white-space: normal;
            }
        }

        &:any-link:hover,
        &:focus-visible {
            text-decoration: underline;
        }

        /* A 44px target around the short time. */
        &:any-link::after {
            content: "";
            position: absolute;
            inset: calc((var(--size-target) - 100%) / -2);

            /* Not over the end of the name, which is on the line above. */
            @container (width < 13.625rem) {
                inset-block-start: 0;
            }
        }
    }
}
</style>
