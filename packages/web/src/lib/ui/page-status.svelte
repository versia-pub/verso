<script lang="ts">
import { type Snippet, tick } from "svelte";
import ErrorState from "./error-state.svelte";
import { focusOn } from "./keep-focus.ts";
import { reveal } from "./motion.ts";

type Props = {
    /** What the page says while it waits or can't load, as muted text. */
    message?: string;
    /** Hides `message` from sight, while a skeleton shows. */
    quiet?: boolean;
    /** Says the load failed, with a Retry button that calls `onretry`. */
    failed?: string;
    /** Makes the failure one row, beside what did load. */
    line?: boolean;
    onretry: () => void;
    /** What takes focus once a Retry has brought it, as the region is empty then. */
    next?: () => HTMLElement | null | undefined;
    /** What shows when none of the others is set. */
    children?: Snippet;
};

let { message, quiet = false, failed, line = false, onretry, next, children }: Props = $props();

let region = $state<HTMLElement>();
let retried = false;

// The button goes away with the problem, so focus moves to what says it is loading.
const retry = (): void => {
    region?.focus();
    retried = true;
    onretry();
};

$effect(() => {
    if (message !== undefined || failed !== undefined || !retried) return;

    retried = false;
    void tick().then(() => {
        const target = next?.();
        if (target && document.activeElement === region) focusOn(target);
    });
});
</script>

<div class="page-status" role="status" tabindex="-1" bind:this={region}>
    {#if message !== undefined}
        <p class={quiet ? "visually-hidden" : "page-status__message"}>{message}</p>
    {:else if failed !== undefined}
        <div class={line ? undefined : "page-status__full"} in:reveal>
            <ErrorState message={failed} onretry={retry} {line} alert={false} />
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

    /* Columns, so an empty or error state can sit in the middle of the space left. */
    .page-status:has(> :global(.empty-state), > :global(.error-state), > .page-status__full),
    .page-status__full {
        display: flex;
        flex: 1 0 auto;
        flex-direction: column;
    }

    /* The sheet has no side padding, so what isn't a row brings its own. */
    .page-status__message {
        margin: 0;
        padding: var(--space-4) var(--post-inset);
        color: var(--muted);
    }
}
</style>
