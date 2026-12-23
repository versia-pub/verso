<script lang="ts">
import ExternalLink from "@lucide/svelte/icons/external-link";
import type { Status } from "../../api/mod.ts";
import { originalUrl } from "../original.ts";
import { metaParts } from "./focal.ts";
import { fullTime } from "./time.ts";

type Props = {
    status: Status;
};

let { status }: Props = $props();

const parts = $derived(metaParts(status, fullTime));
const original = $derived(originalUrl(status.url, location.origin));
</script>

<div class="status-focal-meta">
    <p class="status-focal-meta__line">
        {#each parts as part, i (part)}
            {#if i === 0}
                <time datetime={status.created_at}>{part}</time>
            {:else}
                <span>{part}</span>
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
        font-size: var(--text-meta);
    }

    .status-focal-meta__line {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-1) var(--space-2);
        margin: 0;

        /* Each part brings its own dot, so a wrapped line starts with one rather than ending in one. */
        & > * + *::before {
            content: "·" / "";
            margin-inline-end: var(--space-2);
        }
    }

    .status-focal-meta__original {
        display: inline-flex;
        align-items: center;
        gap: var(--space-1);
    }
}
</style>
