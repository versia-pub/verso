<script lang="ts">
import type { Status } from "../../api/mod.ts";
import Avatar from "../avatar.svelte";
import EmojiText from "./emoji-text.svelte";
import { emojifyHtml } from "./emoji.ts";
import "./status-html.css";
import { splitAcct } from "./handle.ts";
import { quoteMedia } from "./quote.ts";
import { fullTime, relativeTime } from "./time.ts";

type Props = {
    /** The status that is quoted. */
    status: Status;
    /** The instance's domain, for the handle of a local account. */
    domain: string;
    now: Date;
};

let { status, domain, now }: Props = $props();

const name = $derived(status.account.display_name || status.account.username);
const handle = $derived(splitAcct(status.account.acct, domain));
const warned = $derived(status.spoiler_text !== "");
const html = $derived(emojifyHtml(status.content, status.emojis));
const media = $derived(quoteMedia(status));

// Links in clipped text stay out of the tab order; the card link is the keyboard path.
const unfocusLinks = (text: HTMLElement): void => {
    for (const link of text.querySelectorAll("a")) link.tabIndex = -1;
};
</script>

<div class="status-quote">
    <div class="status-quote__head">
        <Avatar name={name} src={status.account.avatar_static} size={20} />
        <span class="status-quote__name" title={name}>
            <EmojiText text={name} emojis={status.account.emojis} />
        </span>
        <span class="status-quote__handle" title="@{handle.user}@{handle.domain}">@{handle.user}</span>
        <a class="status-quote__link" href={status.url}>
            <span class="visually-hidden">Quoted post by {name}, </span>
            <time datetime={status.created_at} title={fullTime(status.created_at)}>
                {relativeTime(status.created_at, now)}
            </time>
        </a>
    </div>

    {#if warned}
        <p class="status-quote__spoiler">
            <EmojiText text={status.spoiler_text} emojis={status.emojis} />
        </p>
    {:else if status.content !== ""}
        <div class="status-quote__text status-html" {@attach unfocusLinks} lang={status.language ?? undefined} dir="auto">
            {@html html}
        </div>
    {/if}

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
        position: relative;
        display: grid;
        gap: var(--space-2);
        min-width: 0;
        padding: var(--space-3);
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
        color: var(--text);
        font-weight: 400;
    }

    @media (hover: hover) {
        .status-quote:hover {
            background: var(--soft);
        }
    }

    .status-quote__head {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-width: 0;
        font-size: var(--text-meta);
    }

    .status-quote__name {
        flex: 0 100 auto;
        min-width: 0;
        overflow: hidden;
        font-weight: 600;
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    .status-quote__handle {
        flex: 0 1 auto;
        min-width: 0;
        overflow: hidden;
        color: var(--muted);
        text-overflow: ellipsis;
        white-space: nowrap;
    }

    /* The link covers the whole card; links in the text stay above it. */
    .status-quote__link {
        flex: none;
        margin-inline-start: auto;
        color: var(--muted);
        text-decoration: none;

        &::after {
            content: "";
            position: absolute;
            inset: 0;
            border-radius: inherit;
        }

        &:focus-visible {
            outline: none;
        }

        &:focus-visible::after {
            outline: 2px solid var(--focus-ring);
            outline-offset: 2px;
        }
    }

    .status-quote__spoiler {
        margin: 0;
        font-weight: 600;
        overflow-wrap: anywhere;
    }

    .status-quote__text {
        display: -webkit-box;
        overflow: hidden;
        overflow-wrap: anywhere;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: 6;
        line-clamp: 6;

        & :global(a) {
            position: relative;
        }

        & :global(pre) {
            overflow: hidden;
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
        margin: 0;
        padding: 0;
        list-style: none;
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
