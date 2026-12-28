<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import type { LoadStatus, LoadTask } from "../load/task.svelte.ts";
import ErrorState from "./error-state.svelte";

type Props =
    & Omit<HTMLAttributes<HTMLDivElement>, "role" | "tabindex">
    & {
        /** The text while loading. */
        loading: string;
        /** The message when loading failed. */
        failed: string;
        /** Makes the failure one row, beside what did load. */
        line?: boolean;
        /** Shown in the region once ready. */
        children?: Snippet;
    }
    & (
        | { task: LoadTask; status?: never; onretry?: never }
        | { status: LoadStatus; onretry: () => void; task?: never }
    );

let { loading, failed, line, task, status, onretry, children, ...rest }: Props = $props();

let region = $state<HTMLElement>();
let mounted = $state(false);

const current = $derived(task?.status ?? status);

// The region exists empty first, so a screen reader announces the text when it arrives.
$effect(() => {
    mounted = true;
});

const retry = (): void => {
    // The button goes while it reloads, and focus would go with it.
    region?.focus();
    if (task !== undefined) void task.run();
    else onretry?.();
};
</script>

<div {...rest} class="load-state" role="status" tabindex="-1" bind:this={region}>
    {#if current === "failed"}
        <ErrorState message={failed} onretry={retry} {line} alert={false} />
    {:else if mounted && (current === "loading" || current === "idle")}
        <p class="load-state__text">{loading}</p>
    {:else if current === "ready"}
        {@render children?.()}
    {/if}
</div>

<style>
@layer components {
    /* Focused only from script, after Retry, to say it is loading. */
    .load-state:focus {
        outline: none;
    }

    .load-state__text {
        margin: 0;
        color: var(--muted);
    }
}
</style>
