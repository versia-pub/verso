<script lang="ts">
import type { Snippet } from "svelte";
import Button from "./button.svelte";

type Props =
    & {
        message: string;
        /** Whether a screen reader is told as soon as it shows. */
        alert?: boolean;
        tone?: "danger";
        /** The id of the message, for a button's `aria-describedby`. */
        id?: string;
    }
    & (
        | {
            action: string;
            onaction: () => void;
            /** Keeps the action's focus but makes it do nothing, while what it started runs. */
            busy?: boolean;
            href?: never;
            children?: never;
        }
        | { action: string; href: string; onaction?: never; busy?: never; children?: never }
        | { children?: Snippet; action?: never; onaction?: never; busy?: never; href?: never }
    );

let { message, action, onaction, busy = false, href, alert = false, tone, id, children }: Props =
    $props();
</script>

<div class="list-notice" class:list-notice--danger={tone === "danger"}>
    <p {id} class="list-notice__message" role={alert ? "alert" : undefined}>{message}</p>
    {#if action !== undefined}
        <Button
            variant="soft"
            onclick={busy ? undefined : onaction}
            aria-disabled={busy ? "true" : undefined}
            {href}
        >{action}</Button>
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
        border-radius: var(--radius-md);
        background: var(--soft);
    }

    /* Reads as a button on the box, and still shows its hover. */
    .list-notice :global(.button.button--soft) {
        background: var(--surface);

        @media (hover: hover) {
            &:not([aria-disabled="true"]):hover {
                border-color: var(--muted);
                background: color-mix(in srgb, var(--text) 6%, var(--surface));
                filter: none;
            }
        }
    }

    .list-notice.list-notice--danger {
        border: 1px solid var(--danger);
        background: color-mix(in srgb, var(--danger) 10%, var(--surface));
        color: var(--text);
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
