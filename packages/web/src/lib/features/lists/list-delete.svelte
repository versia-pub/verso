<!--
@component
The list dialog's content while it asks whether to delete the list.
-->
<script lang="ts">
import Button from "../../ui/button.svelte";
import DialogFrame from "../../ui/dialog-frame.svelte";

type Props = {
    /** The heading gets `{id}-title` and the text `{id}-intro`, for the dialog to point at. */
    id: string;
    /** The list's name. */
    name: string;
    busy: boolean;
    onCancel: () => void;
    onDelete: () => void;
};

let { id, name, busy, onCancel, onDelete }: Props = $props();

let actions = $state<HTMLElement>();

// Cancel is first, so a stray Enter deletes nothing. A long question still shows from its start.
$effect(() => actions?.querySelector("button")?.focus({ preventScroll: true }));
</script>

<DialogFrame {id}>
    {#snippet heading()}
        <h2 class="title list-delete__title" id="{id}-title">Delete <bdi>{name}</bdi>?</h2>
    {/snippet}

    <p class="list-delete__text" id="{id}-intro">
        You'll still follow the people in it. This can't be undone.
    </p>

    {#snippet footer()}
        <div class="list-delete__actions" bind:this={actions}>
            <!-- Focus starts here, and moving it reads out neither the title nor the text. -->
            <Button
                variant="ghost"
                aria-describedby="{id}-title {id}-intro"
                onclick={onCancel}
            >Cancel</Button>
            <Button variant="danger" aria-disabled={busy} onclick={onDelete}>Delete list</Button>
        </div>
    {/snippet}
</DialogFrame>

<style>
@layer components {
    .list-delete__title {
        flex: 1 1 100%;
        min-inline-size: 0;
        overflow-wrap: anywhere;
    }

    .list-delete__text {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .list-delete__actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: var(--space-2);
    }
}
</style>
