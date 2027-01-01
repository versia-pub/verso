<script lang="ts">
import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
import type { Snippet } from "svelte";
import type { Status } from "../../api/mod.ts";
import EmojiText from "./emoji-text.svelte";
import Button from "../button.svelte";
import { statusHtml } from "./html.ts";
import { openedWarnings } from "./opened.ts";
import "./status-clamp.css";
import "./status-html.css";

type Props = {
    status: Pick<Status, "id" | "content" | "spoiler_text" | "emojis" | "language">;
    /** Shows what is behind the content warning, with no button to hide it. */
    revealed?: boolean;
    /**
     * How many lines of the warning or text show before it is cut. A post with a warning then
     * shows only the warning, and the parent spaces what is drawn.
     */
    lines?: number;
    /** What comes after the text, like its media. It is behind the content warning too. */
    children: Snippet;
};

let { status, revealed = false, lines, children }: Props = $props();

const id = $props.id();

const open = $derived(revealed || openedWarnings.has(status.id));
const warned = $derived(status.spoiler_text !== "");
const lang = $derived(status.language ?? undefined);
const html = $derived(statusHtml(status));

// Clipped text has no tab stops; the status's own link is the keyboard path.
const unfocus = (text: HTMLElement): void => {
    for (const element of text.querySelectorAll<HTMLElement>("a, pre, details, summary, table")) {
        element.tabIndex = -1;
    }
};
</script>

{#snippet warning()}
    <TriangleAlert class="status-content__icon" size={16} aria-hidden="true" />
    <span class="visually-hidden">Content warning:</span>
    <p class={lines === undefined ? "status-content__spoiler" : "status-content__summary"}
    style:--status-content-lines={lines} {lang} dir="auto">
    <EmojiText text={status.spoiler_text} emojis={status.emojis} />
</p>
{/snippet}

{#if lines === undefined}
    <div class="status-content">
        {#if warned}
            <div class="status-content__warning">
                {@render warning()}
                {#if !revealed}
                    <Button
                        variant="ghost"
                        size="small"
                        class="status-content__toggle"
                        aria-expanded={open}
                        aria-controls="status-content-{id}"
                        onclick={() => {
                            if (open) openedWarnings.delete(status.id);
                            else openedWarnings.add(status.id);
                        }}
                    >
                        {open ? "Hide post" : "Show post"}
                    </Button>
                {/if}
            </div>
        {/if}

        <div
            id="status-content-{id}"
            class="status-content__body"
            class:status-content__body--warned={warned && !revealed}
            hidden={warned && !open}
        >
            {#if status.content !== ""}
                <div class="status-content__text status-html" {lang} dir="auto">
                    {@html html}
                </div>
            {/if}
            {@render children()}
        </div>
    </div>
{:else if warned}
    <div class="status-content__notice">
        {@render warning()}
    </div>
{:else}
    {#if status.content !== ""}
        <!-- A new element for each text, so the links of an edited one are unfocused too. -->
        {#key html}
            <div
    class="status-content__excerpt status-html"
    style:--status-content-lines={lines}
    {@attach unfocus}
    {lang}
    dir="auto"
>
                {@html html}
            </div>
        {/key}
    {/if}
    {@render children()}
{/if}

<style>
@layer components {
    .status-content__warning {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-1) var(--space-3);
        margin-block-start: var(--space-2);
        padding: var(--space-1) var(--space-1) var(--space-1) var(--space-3);
        border-radius: var(--radius-lg);
        background: var(--soft);

        /* Keeps the button's pressed area off the post's actions. */
        @media (pointer: coarse) {
            margin-block-end: var(--space-0);
        }
    }

    .status-content__spoiler {
        flex: 1 1 12ch;
        margin: 0;
        overflow-wrap: anywhere;
    }

    .status-content__warning :global(.status-content__icon) {
        flex: none;
        color: var(--muted);
    }

    .status-content__warning :global(.status-content__toggle) {
        --edge: var(--border);

        border: var(--line) solid var(--edge);
        box-shadow: var(--edge-ring);
    }

    .status-content__body {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-2);
        margin-block-start: var(--space-1);

        &[hidden] {
            display: none;
        }

        &.status-content__body--warned {
            transition:
                opacity var(--duration-base) var(--ease-out),
                translate var(--duration-base) var(--ease-out);

            @starting-style {
                opacity: 0;
                translate: 0 var(--space-1);
            }
        }
    }

    .status-content__text {
        overflow-wrap: anywhere;
    }
}
</style>
