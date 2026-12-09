<script lang="ts">
import type { Status } from "../../api/mod.ts";
import EmojiText from "./emoji-text.svelte";
import { emojifyHtml } from "./emoji.ts";
import "./status-html.css";

type Props = {
    status: Pick<Status, "content" | "spoiler_text" | "emojis" | "language">;
    /** How many lines of text show before it is cut. */
    lines: number;
};

let { status, lines }: Props = $props();

const html = $derived(emojifyHtml(status.content, status.emojis));

// Links in clipped text stay out of the tab order; the status's own link is the keyboard path.
const unfocusLinks = (text: HTMLElement): void => {
    for (const link of text.querySelectorAll("a")) link.tabIndex = -1;
};
</script>

{#if status.spoiler_text !== ""}
    <p class="status-clip__spoiler" style:--status-clip-lines={lines}>
    <EmojiText text={status.spoiler_text} emojis={status.emojis} />
</p>
{:else if status.content !== ""}
    <!-- A new element for each text, so the links of an edited one are unfocused too. -->
    {#key html}
    <div
    class="status-clip__text status-html"
    style:--status-clip-lines={lines}
    {@attach unfocusLinks}
    lang={status.language ?? undefined}
    dir="auto"
>
        {@html html}
    </div>
    {/key}
{/if}

<style>
@layer components {
    .status-clip__spoiler,
    .status-clip__text {
        display: -webkit-box;
        min-width: 0;
        overflow: hidden;
        overflow-wrap: anywhere;
        -webkit-box-orient: vertical;
        -webkit-line-clamp: var(--status-clip-lines);
        line-clamp: var(--status-clip-lines);
    }

    .status-clip__spoiler {
        margin: 0;
        font-weight: 600;
    }

    /* Plain lines of one size, as the clamp counts lines and not heights. */
    .status-clip__text {
        & :global(a) {
            position: relative;
        }

        & :global(:where(p, ul, ol, blockquote, pre, table, h1, h2, h3, h4, h5, h6)) {
            margin: 0;
        }

        & > :global(* + :where(p, ul, ol, blockquote, pre, table, h1, h2, h3, h4, h5, h6)) {
            margin-block-start: var(--space-1);
        }

        & :global(:where(h1, h2, h3, h4, h5, h6)) {
            font: inherit;
            font-weight: 600;
        }

        & :global(:where(ul, ol)) {
            padding-inline-start: var(--space-5);
        }

        & :global(blockquote) {
            padding-inline-start: var(--space-3);
        }

        /* The clamp doesn't cut a `pre` that scrolls. */
        & :global(pre) {
            overflow: visible;
            padding: 0;
            background: none;
            white-space: pre-wrap;
        }

        /* The clamp doesn't count the lines of a table, so each row becomes a line. */
        & :global(:where(table, thead, tbody, tfoot, tr)) {
            display: block;
        }

        & :global(:where(td, th)) {
            display: inline;
            padding: 0;
            padding-inline-end: var(--space-2);
        }
    }
}
</style>
