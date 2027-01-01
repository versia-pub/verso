<!--
@component
Stands in for what couldn't load: an icon, a sentence and a button that tries again.
-->
<script lang="ts">
import CircleAlert from "@lucide/svelte/icons/circle-alert";
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import Button from "./button.svelte";

type Props = Omit<HTMLAttributes<HTMLDivElement>, "children"> & {
    /** Like "Couldn't load posts." */
    message: string;
    onretry: () => void;
    /** The label of the button. */
    action?: string;
    /** While what the button started runs, it reads "Retrying…", keeps focus and does nothing. */
    busy?: boolean;
    /** Makes it one row, beside what did load. */
    line?: boolean;
    /** Whether a screen reader is told as soon as it shows. Off inside a live region. */
    alert?: boolean;
    /** The element, to find its button for focus. */
    element?: HTMLElement;
    /** More buttons, after the one that tries again. */
    children?: Snippet;
};

let {
    message,
    onretry,
    action = "Retry",
    busy = false,
    line = false,
    alert = true,
    element = $bindable(),
    class: className,
    children,
    ...rest
}: Props = $props();

const uid = $props.id();
</script>

<div class={["error-state", line && "error-state--line", className]} bind:this={element} {...rest}>
    <CircleAlert size={line ? 20 : 24} aria-hidden="true" />
    <p class="error-state__text" id={uid} role={alert ? "alert" : undefined}>{message}</p>
    <Button
        variant="soft"
        size={line ? "small" : undefined}
        aria-describedby={uid}
        aria-disabled={busy ? "true" : undefined}
        onclick={busy ? undefined : onretry}
    >{busy ? "Retrying…" : action}</Button>
    {@render children?.()}
</div>

<style>
@layer components {
    .error-state {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: var(--space-3);
        padding: var(--space-6) var(--space-4);
        text-align: center;

        & > :global(svg) {
            flex: none;
            color: var(--danger);
        }
    }

    /* Last in a column, it sits in the middle of the space left. Doubled to beat the panel's zeroed
       last margin. */
    .error-state:not(.error-state--line):last-child:last-child {
        margin-block: auto;
    }

    .error-state__text {
        margin: 0;
        overflow-wrap: anywhere;
        text-wrap: balance;
    }

    .error-state--line {
        flex-flow: row wrap;
        justify-content: flex-start;
        min-block-size: var(--size-bar);
        padding: var(--space-2) var(--post-inset, var(--space-4));
        text-align: start;
    }

    /* Large text on a small phone puts the button below, before it breaks a word. */
    .error-state--line > .error-state__text {
        flex: 1 1 0;
        min-inline-size: min-content;
        overflow-wrap: break-word;
        text-wrap: pretty;
    }
}
</style>
