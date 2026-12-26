<script lang="ts">
import type { Snippet } from "svelte";
import type { HTMLAttributes } from "svelte/elements";
import Button from "./button.svelte";

type Props =
    & HTMLAttributes<HTMLDivElement>
    & {
        message: string;
        /** Whether a screen reader is told as soon as it shows. */
        alert?: boolean;
        tone?: "danger";
        /** Keeps it off the edges of a flush sheet. */
        inset?: boolean;
        /** The id of the message, for a button's `aria-describedby`. */
        id?: string;
    }
    & (
        | {
            action: string;
            onaction: () => void;
            /** While what the action started runs, it reads "Retrying…", keeps focus and does nothing. */
            busy?: boolean;
            children?: never;
        }
        | { children?: Snippet; action?: never; onaction?: never; busy?: never }
    );

let {
    message,
    action,
    onaction,
    busy = false,
    alert = false,
    tone,
    inset = false,
    id,
    children,
    class: className,
    ...rest
}: Props = $props();
</script>

<div
    class={[
        "list-notice",
        tone === "danger" && "list-notice--danger",
        inset && "list-notice--inset",
        className,
    ]}
    {...rest}
>
    <p {id} class="list-notice__message" role={alert ? "alert" : undefined}>{message}</p>
    {#if action !== undefined}
        <Button
            variant="soft"
            onclick={busy ? undefined : onaction}
            aria-disabled={busy ? "true" : undefined}
        >{busy ? "Retrying…" : action}</Button>
    {:else if children !== undefined}
        <div class="list-notice__actions">
            {@render children()}
        </div>
    {/if}
</div>

<style>
@layer components {
    .list-notice {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: var(--space-3);
        margin-block: var(--space-2);
        padding: var(--space-3) var(--space-4);
        border-radius: var(--radius-lg);
        background: var(--soft);
    }

    /* Reads as a button on the box, and still shows its hover. */
    .list-notice :global(.button.button--soft) {
        --button-fill: var(--surface);

        @media (hover: hover) {
            &:not(:disabled, [aria-disabled="true"]):hover {
                --edge: var(--muted);
            }
        }
    }

    .list-notice.list-notice--danger {
        --edge: var(--danger);

        border: var(--line) solid var(--edge);
        box-shadow: var(--edge-ring);
        background: color-mix(in srgb, var(--danger) 10%, var(--surface));
        color: var(--text);
    }

    .list-notice--inset {
        margin-inline: var(--post-inset);
    }

    .list-notice__actions {
        display: flex;
        flex-wrap: wrap;
        gap: var(--space-2);
    }

    .list-notice__message {
        margin: 0;
    }
}
</style>
