<script lang="ts">
import CircleAlert from "@lucide/svelte/icons/circle-alert";
import LoaderCircle from "@lucide/svelte/icons/loader-circle";
import X from "@lucide/svelte/icons/x";
import type { OutboxPost } from "../../app/outbox.svelte.ts";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";

type Props = {
    post: OutboxPost;
};

let { post }: Props = $props();

const app = useApp();
let footer: HTMLElement | undefined;

const retry = (): void => {
    // The button goes, so focus moves off it first.
    footer?.focus({ preventScroll: true });
    app.outbox.retry(post.id);
};
</script>

<div class="pending-footer" tabindex="-1" bind:this={footer}>
    {#if post.state === "posting"}
        <p class="pending-footer__posting">
            <span class="pending-footer__spinner" aria-hidden="true">
                <LoaderCircle size={16} />
            </span>
            Posting…
        </p>
    {:else}
        <p class="pending-footer__error">
            <CircleAlert size={18} aria-hidden="true" />
            <span>Couldn't {post.scheduled ? "schedule" : "post"}: {post.reason}</span>
        </p>
        <div class="pending-footer__actions">
            <Button variant="soft" onclick={retry}>Retry</Button>
            <Button variant="ghost" onclick={() => app.outbox.edit(post.id)}>Edit</Button>
            <Button
                variant="icon"
                class="pending-footer__dismiss"
                aria-label="Dismiss"
                onclick={() => app.outbox.dismiss(post.id)}
            >
                <X size={20} aria-hidden="true" />
            </Button>
        </div>
    {/if}
</div>

<style>
@layer components {
    /* Room at the sides for the focus ring, without moving the content. */
    .pending-footer {
        margin-inline: calc(-1 * var(--space-2));
        padding-inline: var(--space-2);
    }

    /* Close, so the ring clears the text above it and the divider below. */
    .pending-footer:focus-visible {
        border-radius: var(--radius-sm);
        outline-offset: 0;
    }

    .pending-footer__posting,
    .pending-footer__error {
        font-size: var(--text-sm);
        font-weight: 600;
    }

    /* As tall as the row of actions, so nothing below moves when the post lands. */
    .pending-footer__posting {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        min-height: var(--size-action);
        margin: 0;
        color: var(--muted);
    }

    .pending-footer__spinner {
        display: flex;

        @media (prefers-reduced-motion: no-preference) {
            animation: pending-footer-spin 0.9s linear infinite;
        }
    }

    .pending-footer__error {
        display: flex;
        gap: var(--space-2);
        margin: var(--space-1) 0 0;
        color: var(--danger);
        overflow-wrap: anywhere;

        & :global(svg) {
            flex: none;
            /* Centres it on the first line. */
            margin-block-start: calc((1lh - 1.125rem) / 2);
        }
    }

    .pending-footer__actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-3);
        margin-block: var(--space-2) var(--space-1);
    }

    .pending-footer__actions :global(.pending-footer__dismiss) {
        margin-inline-start: auto;
        /* Puts the icon, not its target, at the edge where the bookmark icon is. */
        margin-inline-end: calc(-1 * var(--space-3));
    }

    @keyframes pending-footer-spin {
        to {
            rotate: 1turn;
        }
    }
}
</style>
