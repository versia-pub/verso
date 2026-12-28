<script lang="ts">
import type { Account } from "../../api/mod.ts";
import Chip from "../chip.svelte";
import EmojiText from "./emoji-text.svelte";
import { splitAcct } from "./handle.ts";
import { nameOf } from "./name.ts";

type Props = {
    account: Pick<Account, "acct" | "username" | "display_name" | "emojis">;
    /** The instance's domain, for a local account. */
    domain: string;
    /**
     * A row's, a stacked and a focal name link to the profile. Stacked puts the handle and domain
     * on a line under the name. A compact author is not a link and has no domain, and a compact one
     * in `full` has it.
     */
    size?: "row" | "stacked" | "focal" | "compact" | "full";
    /** The id of the name, for what is named by the author. */
    nameId?: string;
};

let { account, domain, size = "row", nameId }: Props = $props();

const name = $derived(nameOf(account));
const handle = $derived(splitAcct(account.acct, domain));
const linked = $derived(size !== "compact" && size !== "full");
</script>

<span class="status-author">
    <svelte:element
        this={linked ? "a" : "span"}
        id={nameId}
        class={["status-author__name", "truncate", `status-author__name--${size}`]}
        href={linked ? `/@${account.acct}` : undefined}
        dir="auto"
        title={name}
    >
        <EmojiText text={name} emojis={account.emojis} />
    </svelte:element>
    <span class={["status-author__address", `status-author__address--${size}`]}>
        <span class={["status-author__handle", "truncate", `status-author__handle--${size}`]}
            title="@{handle.user}@{handle.domain}">@{handle.user}</span>
        {#if size !== "compact" && account.acct.includes("@")}
            <Chip class={["status-author__domain", "truncate", `status-author__domain--${size}`]}
                title="@{handle.user}@{handle.domain}">
                <span class="status-author__domain-text">{handle.domain}</span>
            </Chip>
        {/if}
    </span>
</span>

<style>
@layer components {
    /* The name, handle and domain are flex items of the parent, beside what it adds. */
    .status-author {
        display: contents;
    }

    /* Shrinks last, after the handle and the domain, but not below 8ch or its own width if that is
       less: the automatic minimum of a clipped item is the smaller of its content and its width. */
    .status-author__name {
        flex: 0 1 max-content;
        width: 8ch;
        overflow: clip;
        color: var(--text);

        &:any-link {
            /* Above the press targets of the time and the pencil, which can reach over its end. */
            position: relative;
            z-index: 1;
            text-decoration: none;
        }

        &:any-link:hover,
        &:focus-visible {
            text-decoration: underline;
        }

        /* The width at which status-header.svelte wraps. */
        @container (width < 13.625rem) {
            &.status-author__name--row {
                flex-basis: 100%;
                min-width: 0;
            }
        }

        /* The rest of the avatar's line, at the widths at which status-compact-head.svelte wraps. */
        @container (width < 12rem) {
            &.status-author__name--compact {
                flex-basis: calc(100% - 20px - var(--space-2));
                min-width: 0;
            }
        }

        /* Shrinks after the handle and before the domain. Weights less far apart also take part of a
           pixel from the others, which is enough to cut them. */
        &.status-author__name--full {
            flex-shrink: 1e4;
            width: 3.5ch;

            @container (width < 17.5rem) {
                flex-basis: calc(100% - 20px - var(--space-2));
            }
        }

        /* Takes what the time and markers leave from its basis up, but no more than its text, so
           the space beside it is the row's to tap. */
        &.status-author__name--stacked {
            flex: 1 1 3.5ch;
            min-width: 0;
            max-width: max-content;
        }

        /* The author in full: the name wraps, even where it has no spaces. */
        &.status-author__name--focal {
            flex-basis: 100%;
            width: auto;
            min-width: 0;
            overflow: visible;
            overflow-wrap: anywhere;
            text-align: left;
            text-wrap: balance;
            white-space: normal;
        }
    }

    /* The handle and domain, on a line of their own under a stacked name, after the time. */
    .status-author__address {
        display: contents;

        &.status-author__address--stacked {
            display: flex;
            flex-basis: 100%;
            order: 1;
            align-items: center;
            gap: var(--space-1);
            min-width: 0;
        }
    }

    .status-author__handle,
    .status-author :global(.status-author__domain) {
        color: var(--muted);
    }

    /* Shrinks first, to nothing, ahead of the domain and the name. */
    .status-author__handle {
        flex: 0 10000 auto;
        min-width: 0;
        /* Keeps the @ in front in right-to-left languages. */
        direction: ltr;
        unicode-bidi: isolate;

        /* Basis 0, so a long one doesn't ask for a line before it shrinks. */
        @container (width < 13.625rem) {
            &.status-author__handle--row {
                flex: 1 1 0;
                max-width: max-content;
            }
        }

        @container (width < 12rem) {
            &.status-author__handle--compact {
                flex: 1 1 0;
                max-width: max-content;
            }
        }

        /* A line of its own with the domain, so it keeps room for its ellipsis, as the name does. */
        &.status-author__handle--stacked {
            flex: 0 1 max-content;
            width: 3ch;
            min-width: auto;
            overflow: clip;
        }

        &.status-author__handle--full {
            flex: 0 1e8 max-content;
            width: 5ch;
            min-width: auto;
            overflow: clip;

            @container (width < 17.5rem) {
                flex: 1 1 0;
                max-width: max-content;
            }
        }

        &.status-author__handle--focal {
            overflow-wrap: anywhere;
            white-space: normal;
        }
    }

    /* Shrinks after the handle, to 3ch, and before the name. */
    .status-author :global(.status-author__domain) {
        flex: 0 100 auto;
        /* 3ch plus part of the padding, so a clipped domain still shows some text. */
        min-width: calc(3ch + var(--space-1));
        max-width: calc(14ch + var(--space-1));
    }

    /* As the handle, so the two share what the time leaves. */
    @container (width < 13.625rem) {
        .status-author :global(.status-author__domain.status-author__domain--row) {
            flex: 1 1 0;
            max-width: max-content;
        }
    }

    /* A line with only the handle has room for a long one, and the two shrink together. */
    .status-author :global(.status-author__domain.status-author__domain--stacked) {
        flex-shrink: 1;
        max-width: none;
    }

    /* Shrinks last, and shares a second line with the handle. */
    .status-author :global(.status-author__domain.status-author__domain--full) {
        flex-shrink: 1;
        max-width: none;

        @container (width < 17.5rem) {
            flex: 1 1 0;
            max-width: max-content;
        }
    }

    .status-author :global(.status-author__domain.status-author__domain--focal) {
        min-width: 0;
        max-width: none;
        overflow-wrap: anywhere;
        white-space: normal;
    }

    /* Not `.truncate`, since a focal author wraps the domain. */
    .status-author__domain-text {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
    }
}
</style>
