<script lang="ts">
import type { Status } from "../../api/mod.ts";
import Avatar from "../avatar.svelte";
import EmojiText from "./emoji-text.svelte";
import { splitAcct } from "./handle.ts";
import { nameOf } from "./name.ts";
import { postPath } from "./post-path.ts";
import { quoteMedia } from "./quote.ts";
import RelativeTime from "./relative-time.svelte";
import StatusClip from "./status-clip.svelte";

type Props = {
    /** The status that is quoted. */
    status: Status;
    /** The instance's domain, for the handle of a local account. */
    domain: string;
};

let { status, domain }: Props = $props();

const name = $derived(nameOf(status.account));
const handle = $derived(splitAcct(status.account.acct, domain));
const media = $derived(quoteMedia(status));
</script>

<div class="status-quote">
    <div class="status-quote__head">
        <Avatar name={name} src={status.account.avatar_static} size={20} />
        <span class="status-quote__name" title={name}>
            <EmojiText text={name} emojis={status.account.emojis} />
        </span>
        <span class="status-quote__handle" title="@{handle.user}@{handle.domain}">@{handle.user}</span>
        <a class="status-quote__link" href={postPath(status)}>
            <span class="visually-hidden">Quoted post by {name}, </span>
            <RelativeTime at={status.created_at} />
        </a>
    </div>

    <StatusClip {status} lines={6} />

    {#if media.kind === "hidden"}
        <p class="status-quote__sensitive">Sensitive media</p>
    {:else if media.kind === "thumbs"}
        <ul class="status-quote__thumbs">
            {#each media.items as item (item.id)}
                <li class="status-quote__thumb">
                    <img
                        class="status-quote__picture"
                        src={item.preview_url ?? undefined}
                        alt={item.description ?? ""}
                        loading="lazy"
                    />
                </li>
            {/each}
        </ul>
    {/if}
</div>

<style>
@layer components {
    .status-quote {
        --status-quote-thumb: 4rem;
        container-type: inline-size;
        position: relative;
        display: grid;
        gap: var(--space-2);
        min-width: 0;
        padding: var(--space-3);
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
        color: var(--text);
        font-weight: 400;
        transition: background-color var(--duration-fast) var(--ease-out);
    }

    @media (hover: hover) {
        .status-quote:hover {
            background: var(--hover);
        }
    }

    /* A link in the text is its own target, so it doesn't press the card. */
    .status-quote:active:not(:has(a:not(.status-quote__link):active)) {
        background: var(--press);
    }

    .status-quote__head {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-width: 0;
        font-size: var(--text-meta);

        /* Less than an avatar (1.25rem), an 8ch name (4.8125), the gaps (1.5) and a time like
           "30 Sept" (4.4375): the handle and time take a second line. */
        @container (width < 12rem) {
            flex-wrap: wrap;
            row-gap: 0;
        }
    }

    /* Shrinks last, like a row's header, and not below 8ch or its own width if that is less. */
    .status-quote__name {
        flex: 0 1 max-content;
        width: 8ch;
        overflow: clip;
        font-family: var(--font-display);
        font-weight: 600;
        text-overflow: ellipsis;
        white-space: nowrap;

        /* The rest of the avatar's line. */
        @container (width < 12rem) {
            flex-basis: calc(100% - 20px - var(--space-2));
            min-width: 0;
        }
    }

    .status-quote__handle {
        flex: 0 10000 auto;
        min-width: 0;
        overflow: hidden;
        color: var(--muted);
        text-overflow: ellipsis;
        white-space: nowrap;

        /* Basis 0, so a long one doesn't ask for a line before it shrinks. */
        @container (width < 12rem) {
            flex: 1 1 0;
            max-width: max-content;
        }
    }

    /* The link covers the whole card; links in the text stay above it. */
    .status-quote__link {
        flex: none;
        margin-inline-start: auto;
        text-decoration: none;

        /* A date too long to share the line takes the next one, and wraps if wider than the row. */
        @container (width < 12rem) {
            max-width: 100%;
            text-align: end;

            & :global(.relative-time) {
                white-space: normal;
            }
        }

        &::after {
            content: "";
            position: absolute;
            inset: 0;
            border-radius: var(--radius-md);
        }

        &:focus-visible {
            outline: none;
        }

        &:focus-visible::after {
            outline: var(--focus-width) solid var(--focus-ring);
            outline-offset: 2px;
        }
    }

    .status-quote__sensitive {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-sm);
    }

    .status-quote__thumbs {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-1);
    }

    .status-quote__thumb {
        width: var(--status-quote-thumb);
        height: var(--status-quote-thumb);
    }

    .status-quote__picture {
        display: block;
        width: 100%;
        height: 100%;
        border-radius: var(--radius-xs);
        object-fit: cover;
        outline: 1px solid var(--image-outline);
        outline-offset: -1px;
    }
}
</style>
