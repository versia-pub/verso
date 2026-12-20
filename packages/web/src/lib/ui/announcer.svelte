<script lang="ts">
import { untrack } from "svelte";
import { announcement } from "./announce.svelte.ts";

// A region that appears, as in a dialog that opens, would otherwise read out an old message.
const since = untrack(() => announcement.current.id);
const current = $derived(announcement.current);
</script>

<div class="visually-hidden" role="status">
    {#if current.id > since}
        {#key current.id}<span>{current.text}</span>{/key}
    {/if}
</div>
