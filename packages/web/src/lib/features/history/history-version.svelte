<script lang="ts">
import PollOptionList from "../../ui/status/poll-option-list.svelte";
import StatusContent from "../../ui/status/status-content.svelte";
import StatusMedia from "../../ui/status/status-media.svelte";
import { fullTime } from "../../ui/status/time.ts";
import type { HistoryRow, HistoryTarget } from "./history.ts";

type Props = HistoryRow & {
    /** The post it is a version of. */
    target: HistoryTarget;
};

let { label, version, target }: Props = $props();

const status = $derived({ ...version, id: target.id, language: target.language });
const empty = $derived(
    version.content === "" && version.media_attachments.length === 0 && version.poll === undefined,
);
</script>

<div class="history-version">
    <h3 class="history-version__heading">
        {#if label !== undefined}
            <span class="history-version__label">{label}</span> ·
        {/if}
        <time datetime={version.created_at}>{fullTime(version.created_at)}</time>
    </h3>

    <StatusContent {status} revealed>
        <StatusMedia
            id={target.id}
            items={version.media_attachments}
            sensitive={version.sensitive}
        />
        {#if version.poll !== undefined}
            <PollOptionList
                options={version.poll.options}
                emojis={version.emojis}
                multiple={target.poll?.multiple ?? false}
            />
        {/if}
        {#if empty}
            <p class="history-version__empty">No text</p>
        {/if}
    </StatusContent>
</div>

<style>
@layer components {
    .history-version__heading {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-meta);
        font-weight: 500;
    }

    .history-version__label {
        color: var(--text);
        font-weight: 600;
    }

    .history-version__empty {
        margin: 0;
        color: var(--muted);
    }
}
</style>
