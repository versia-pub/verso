<script lang="ts">
import type { Snippet } from "svelte";
import ListNotice from "./list-notice.svelte";
import { reveal } from "./motion.ts";

type Props = {
    /** What the page says while it waits or can't load, as muted text. */
    message?: string;
    /** Hides `message` from sight, while a skeleton shows. */
    quiet?: boolean;
    /** Says the thing doesn't exist, with a way home. */
    missing?: string;
    /** Says the load failed, with a Retry button that calls `onretry`. */
    failed?: string;
    onretry: () => void;
    /** What shows when none of the others is set. */
    children?: Snippet;
};

let { message, quiet = false, missing, failed, onretry, children }: Props = $props();

let region = $state<HTMLElement>();

// The button goes away with the problem, so focus moves to what says it is loading.
const retry = (): void => {
    region?.focus();
    onretry();
};
</script>

<div class="page-status" role="status" tabindex="-1" bind:this={region}>
    {#if missing !== undefined}
        <div class="page-status__notice">
            <ListNotice message={missing} action="Home" href="/" />
        </div>
    {:else if message !== undefined}
        <p class={quiet ? "visually-hidden" : "page-status__message"}>{message}</p>
    {:else if failed !== undefined}
        <div class="page-status__notice" in:reveal>
            <ListNotice message={failed} action="Retry" onaction={retry} />
        </div>
    {:else}
        {@render children?.()}
    {/if}
</div>

<style>
@layer components {
    /* Focused only from script, after Retry, to say it is loading. */
    .page-status:focus {
        outline: none;
    }

    /* A column, so an empty state can sit in the middle of the space left. */
    .page-status:has(> :global(.empty-state)) {
        display: flex;
        flex: 1 0 auto;
        flex-direction: column;
    }

    /* The sheet has no side padding, so what isn't a row brings its own. */
    .page-status__message,
    .page-status__notice {
        margin: 0;
        padding-inline: var(--post-inset);
        color: var(--muted);
    }

    .page-status__message {
        padding-block: var(--space-4);
    }
}
</style>
