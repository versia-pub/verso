<!--
@component
The question before a list is deleted, in a dialog on top of the list's.
-->
<script lang="ts">
import Button from "../../ui/button.svelte";
import { dialogClosing } from "../../ui/dialog-closing.svelte.ts";
import { focusOnOpen } from "../../ui/dialog-focus.ts";
import DialogFrame from "../../ui/dialog-frame.svelte";
import Modal from "../../ui/modal.svelte";
import { quoted } from "../../ui/status/plain-text.ts";

type Props = {
    /** The list's name. */
    name: string;
    busy: boolean;
    onDelete: () => void;
    /** Called once it has closed and faded out. */
    onClose: () => void;
};

let { name, busy, onDelete, onClose }: Props = $props();

const id = $props.id();

let dialog = $state<HTMLDialogElement>();
let actions = $state<HTMLElement>();
const closing = dialogClosing(() => dialog, () => onClose());

export const close = (): void => closing.close();

// Cancel is first, so a stray Enter deletes nothing. A long question still shows from its start.
const onOpen = (): void => focusOnOpen(actions?.querySelector("button"));
</script>

<Modal
    kind="sheet"
    bind:element={dialog}
    open
    class="list-delete"
    aria-labelledby="{id}-title"
    aria-describedby="{id}-intro"
    {onOpen}
    onclose={closing.closed}
>
    <DialogFrame {id} title="Delete {quoted(name)}?" onClose={close}>
        <p class="list-delete__text" id="{id}-intro">
            The people in it aren’t told, and you keep following them.
        </p>

        {#snippet footer()}
            <div class="form-foot" bind:this={actions}>
                <div class="form-foot__end">
                    <Button variant="ghost" onclick={close}>Cancel</Button>
                    <Button variant="danger" aria-disabled={busy} onclick={onDelete}>
                        Delete list
                    </Button>
                </div>
            </div>
        {/snippet}
    </DialogFrame>
</Modal>

<style>
@layer components {
    /* Its own, as the list dialog's are inherited. A name that fills the window scrolls it all. */
    :global(.modal.list-delete) {
        --modal-width: var(--width-lg);
        --dialog-body-min: max-content;
    }

    .list-delete__text {
        margin: 0;
    }
}
</style>
