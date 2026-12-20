<script lang="ts">
import { untrack } from "svelte";
import { announcement } from "./announce.svelte.ts";

type Props = {
    /**
     * The dialog this is in. Its `close` event comes a task after it closes, so it says nothing
     * once closed.
     */
    dialog?: HTMLDialogElement;
};

let { dialog }: Props = $props();

// A region that appears, as in a dialog that opens, would otherwise read out an old message.
const since = untrack(() => announcement.current.id);
// Not reactive on `open`, which is read when a message arrives.
const current = $derived(dialog?.open === false ? { text: "", id: 0 } : announcement.current);
</script>

<div class="visually-hidden" role="status">
    {#if current.id > since}
        {#key current.id}<span>{current.text}</span>{/key}
    {/if}
</div>
