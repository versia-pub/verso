<script lang="ts">
import type { Status } from "../../api/mod.ts";
import { metaParts, stats } from "./focal.ts";
import { fullTime } from "./time.ts";

type Props = {
    status: Status;
};

let { status }: Props = $props();

const parts = $derived(metaParts(status, fullTime));
const counts = $derived(stats(status));
</script>

<div class="status-focal-meta">
    <p class="status-focal-meta__line">
        {#each parts as part, i (part)}
            {#if i === 0}
                <time datetime={status.created_at}>{part}</time>
            {:else}
                <span aria-hidden="true">·</span>
                <span>{part}</span>
            {/if}
        {/each}
    </p>
    {#if counts.length > 0}
        <ul class="status-focal-meta__stats" aria-label="Counts">
            {#each counts as { count, label } (label)}
                <li><strong class="status-focal-meta__count">{count}</strong> {label}</li>
            {/each}
        </ul>
    {/if}
</div>

<style>
@layer components {
    .status-focal-meta {
        display: grid;
        gap: var(--space-2);
        padding-block-start: var(--space-1);
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .status-focal-meta__line {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-1) var(--space-2);
        margin: 0;
    }

    .status-focal-meta__stats {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-1) var(--space-4);
        margin: 0;
        padding: 0;
        list-style: none;
    }

    .status-focal-meta__count {
        color: var(--text);
        font-weight: 600;
    }
}
</style>
