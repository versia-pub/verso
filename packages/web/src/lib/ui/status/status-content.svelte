<script lang="ts">
import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
import type { Snippet } from "svelte";
import type { Status } from "../../api/mod.ts";
import EmojiText from "./emoji-text.svelte";
import { emojifyHtml } from "./emoji.ts";

type Props = {
    status: Status;
    /** What comes after the text, like its media. It is behind the content warning too. */
    children: Snippet;
};

let { status, children }: Props = $props();

const id = $props.id();
let open = $state(false);

const warned = $derived(status.spoiler_text !== "");
const html = $derived(emojifyHtml(status.content, status.emojis));
</script>

<div class="status-content">
    {#if warned}
        <div class="status-content__warning">
            <TriangleAlert class="status-content__icon" size={18} aria-hidden="true" />
            <p class="status-content__spoiler">
                <EmojiText text={status.spoiler_text} emojis={status.emojis} />
            </p>
            <button
                type="button"
                class="status-content__toggle"
                aria-expanded={open}
                aria-controls="status-content-{id}"
                onclick={() => (open = !open)}
            >
                {open ? "Hide post" : "Show post"}
            </button>
        </div>
    {/if}

    <div
        id="status-content-{id}"
        class="status-content__body"
        class:status-content__body--warned={warned}
        hidden={warned && !open}
    >
        {#if status.content !== ""}
            <div class="status-content__text" lang={status.language ?? undefined} dir="auto">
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
        background: transparent;
        color: var(--text);
        font-size: var(--text-sm);
        font-weight: 600;
        cursor: pointer;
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
        overflow-wrap: anywhere;

        & :global(p) {
            margin: 0 0 var(--space-3);
        }

        & :global(p:last-child) {
            margin-bottom: 0;
        }

        & :global(a) {
            color: var(--link);
        }

        & :global(.emoji) {
            height: 1.2em;
            vertical-align: -0.25em;
        }

        & :global(.invisible) {
            display: none;
        }

        & :global(.ellipsis)::after {
            content: "…";
        }

        & :global(code),
        & :global(pre) {
            font-family: var(--font-mono);
            font-size: 0.9em;
        }

        & :global(pre) {
            overflow-x: auto;
            padding: var(--space-3);
            border-radius: var(--radius-sm);
            background: var(--soft);
        }
    }

    @media (hover: hover) {
        .status-content__toggle:hover {
            background: var(--accent-soft);
        }
    }
}
</style>
