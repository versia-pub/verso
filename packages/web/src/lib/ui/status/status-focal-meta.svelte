<script lang="ts">
import ExternalLink from "@lucide/svelte/icons/external-link";
import type { Status } from "../../api/mod.ts";
import { originalUrl } from "../original.ts";
import { metaParts } from "./focal.ts";
import { fullTime } from "./time.ts";

type Props = {
    status: Status;
    /** Shows the post's edit history. Without it "Edited" is plain text. */
    onhistory?: () => void;
};

let { status, onhistory }: Props = $props();

const parts = $derived(metaParts(status, fullTime));
const original = $derived(originalUrl(status.url, location.origin));
</script>

<div class="status-focal-meta">
    <p class="status-focal-meta__line">
        {#each parts as part, i (part.text)}
            {#if i === 0}
                <time datetime={status.created_at}>{part.text}</time>
            {:else if part.editedAt !== undefined && onhistory !== undefined}
                <!-- Wrapped, so the dot before it isn't part of the button. -->
                <span>
                    <button type="button" class="status-focal-meta__edited"
                        aria-label="{part.text}, show history" aria-haspopup="dialog"
                        title={fullTime(part.editedAt)} onclick={onhistory}>{part.text}</button>
                </span>
            {:else}
                <span>{part.text}</span>
            {/if}
        {/each}
        {#if original !== undefined}
            <span>
                <a class="status-focal-meta__original" href={original} target="_blank"
                    rel="noopener noreferrer">
                    Open original
                    <ExternalLink size={16} aria-hidden="true" />
                </a>
            </span>
        {/if}
    </p>
</div>

<style>
@layer components {
    .status-focal-meta {
        display: grid;
        gap: var(--space-2);
        color: var(--muted);
    }

    .status-focal-meta__line {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-1);
        margin: 0;

        /* Each part brings its own dot, so a wrapped line starts with one rather than ending in one. */
        & > * + *::before {
            content: "·" / "";
            margin-inline-end: var(--space-1);
        }
    }

    .status-focal-meta__edited,
    .status-focal-meta__original {
        position: relative;

        /* A target as tall as fits between what is above and the actions' targets below. */
        &::after {
            content: "";
            position: absolute;
            inset: calc(-1 * var(--space-1)) 0 calc(-1 * var(--space-0));
        }
    }

    .status-focal-meta__edited {
        border-radius: var(--radius-sm);
        text-decoration: underline;
        text-underline-offset: var(--underline-offset);
        transition: color var(--duration-fast) var(--ease-out);

        @media (hover: hover) {
            &:hover {
                color: var(--text);
            }
        }
    }

    .status-focal-meta__original {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
    }
}
</style>
