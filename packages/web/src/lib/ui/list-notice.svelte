<script lang="ts">
import Button from "./button.svelte";

type Props = {
    message: string;
    /** The label of the button. */
    action: string;
    /** Whether a screen reader is told as soon as it shows. */
    alert?: boolean;
} & ({ onaction: () => void; href?: never } | { href: string; onaction?: never });

let { message, action, onaction, href, alert = false }: Props = $props();
</script>

<div class="list-notice" role={alert ? "alert" : undefined}>
    <p class="list-notice__message">{message}</p>
    <Button variant="soft" onclick={onaction} {href}>{action}</Button>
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

        &:hover {
            border-color: var(--muted);
            background: color-mix(in srgb, var(--text) 6%, var(--surface));
            filter: none;
        }
    }

    .list-notice__message {
        margin: 0;
    }
}
</style>
