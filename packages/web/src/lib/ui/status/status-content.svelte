<script lang="ts">
import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
import type { Snippet } from "svelte";
import type { Status } from "../../api/mod.ts";
import EmojiText from "./emoji-text.svelte";
import { statusHtml } from "./html.ts";
import { openedWarnings } from "./opened.ts";
import "./status-html.css";

type Props = {
    status: Pick<Status, "id" | "content" | "spoiler_text" | "emojis" | "language">;
    /** Shows what is behind the content warning, with no button to hide it. */
    revealed?: boolean;
    /** What comes after the text, like its media. It is behind the content warning too. */
    children: Snippet;
};

let { status, revealed = false, children }: Props = $props();

const id = $props.id();

const open = $derived(revealed || openedWarnings.has(status.id));
const warned = $derived(status.spoiler_text !== "");
const lang = $derived(status.language ?? undefined);
const html = $derived(statusHtml(status));
</script>

<div class="status-content">
    {#if warned}
        <div class="status-content__warning">
            <TriangleAlert class="status-content__icon" size={16} aria-hidden="true" />
            <span class="visually-hidden">Content warning:</span>
            <p class="status-content__spoiler" {lang} dir="auto">
                <EmojiText text={status.spoiler_text} emojis={status.emojis} />
            </p>
            {#if !revealed}
                <button
                    type="button"
                    class="status-content__toggle"
                    aria-expanded={open}
                    aria-controls="status-content-{id}"
                    onclick={() => {
                        if (open) openedWarnings.delete(status.id);
                        else openedWarnings.add(status.id);
                    }}
                >
                    {open ? "Hide post" : "Show post"}
                </button>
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

<style>
@layer components {
    .status-content__warning {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-1) var(--space-3);
        margin-block-start: var(--space-2);
        padding: var(--space-2) var(--space-2) var(--space-2) 0.875rem;
        border-radius: var(--radius-md);
        background: var(--soft);
    }

    .status-content__spoiler {
        flex: 1 1 12ch;
        margin: 0;
        font-weight: 600;
        overflow-wrap: anywhere;
    }

    .status-content__warning :global(.status-content__icon) {
        flex: none;
        color: var(--muted);
    }

    .status-content__toggle {
        position: relative;
        display: inline-flex;
        align-items: center;
        min-height: 2.25rem;
        padding: 0 var(--space-3);
        border: 1px solid var(--border);
        border-radius: var(--radius-pill);
        color: var(--text);
        font-size: var(--text-sm);
        font-weight: 600;
        transition:
            border-color var(--duration-fast) var(--ease-out),
            scale var(--duration-press) var(--ease-out);

        &:not(:disabled):active {
            scale: var(--scale-press);
        }

        /* Keeps the 44px target around the smaller pill. */
        &::after {
            content: "";
            position: absolute;
            inset: calc((2.25rem - var(--size-target)) / 2) 0;
        }
    }

    @media (hover: hover) {
        .status-content__toggle:hover {
            border-color: var(--muted);
        }
    }

    .status-content__body {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: 0.625rem;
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
                translate: 0 0.25rem;
            }
        }
    }

    .status-content__text {
        font-size: var(--status-text, inherit);
        overflow-wrap: anywhere;
    }
}
</style>
