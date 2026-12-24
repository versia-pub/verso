<script lang="ts">
import type { Snippet } from "svelte";
import type { Status } from "../../api/mod.ts";
import { textlessLabel } from "./labels.ts";
import PollOptionList from "./poll-option-list.svelte";
import RelativeTime from "./relative-time.svelte";
import StatusCompactHead from "./status-compact-head.svelte";
import StatusContent from "./status-content.svelte";
import StatusThumbs from "./status-thumbs.svelte";

type Props = {
    status: Status;
    /** The instance's domain, for the handle of a local account. */
    domain: string;
    /** How many lines of the warning or text show before it is cut. */
    lines: number;
    /** Shows the author's row, which a sentence about the post can stand in for. */
    head?: boolean;
    /** Leaves out thumbnails and poll, and names them only for a post without text or warning. */
    textOnly?: boolean;
    /** Shows the author's whole handle, with the domain if they are remote. */
    fullHandle?: boolean;
    /** What is at the end of the author's row, in place of the time. */
    time?: Snippet;
};

let {
    status,
    domain,
    lines,
    head = true,
    textOnly = false,
    fullHandle = false,
    time,
}: Props = $props();

const textless = $derived(textOnly ? textlessLabel(status) : undefined);
</script>

{#snippet ago()}
    <RelativeTime at={status.created_at} />
{/snippet}

<div class="status-compact">
    {#if head}
        <StatusCompactHead account={status.account} {domain} {fullHandle} end={time ?? ago} />
    {/if}

    <StatusContent {status} {lines}>
        {#if !textOnly}
            <StatusThumbs {status} />
            {#if status.poll !== null}
                <PollOptionList
                    options={status.poll.options}
                    emojis={status.poll.emojis}
                    multiple={status.poll.multiple}
                    limit={4}
                />
            {/if}
        {:else if textless !== undefined}
            <p class="status-compact__textless">{textless}</p>
        {/if}
    </StatusContent>
</div>

<style>
@layer components {
    .status-compact {
        container-type: inline-size;
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-2);
        min-width: 0;
    }

    .status-compact__textless {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-sm);
    }
}
</style>
