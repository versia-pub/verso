<script lang="ts">
import LoadState from "../../ui/load-state.svelte";
import type { FollowList } from "./follow-list.svelte.ts";

type Props = {
    list: FollowList;
    /** What takes focus from Retry once the follow buttons have loaded. */
    next: HTMLElement | undefined;
};

let { list, next }: Props = $props();

let notice = $state<HTMLElement>();

// Shown from a failure until a load succeeds, so the first load shows no loading text.
const relationships = $derived(list.relationships);
const status = $derived(
    relationships === undefined || relationships.error === undefined
        ? "ready"
        : relationships.status,
);

const retry = async (): Promise<void> => {
    await relationships?.run();

    if (relationships?.status === "ready" && notice?.contains(document.activeElement)) {
        next?.focus({ preventScroll: true });
    }
};
</script>

{#if relationships !== undefined}
    <div
    class={[
        "relationships-notice",
        status !== "ready" && "relationships-notice--shown",
        status === "failed" && "relationships-notice--failed",
    ]}
    bind:this={notice}
>
    <LoadState
        {status}
        onretry={() => void retry()}
        loading="Loading follow buttons…"
        failed="Couldn't load follow buttons."
        line
    />
</div>
{/if}

<style>
@layer components {
    .relationships-notice {
        padding-inline: var(--post-inset);

        /* As tall as the error row, so Retry doesn't move the list. */
        &.relationships-notice--shown {
            display: grid;
            align-content: center;
            min-block-size: var(--size-bar);
        }

        /* The error row brings its own padding. */
        &.relationships-notice--failed {
            padding: 0;
        }
    }
}
</style>
