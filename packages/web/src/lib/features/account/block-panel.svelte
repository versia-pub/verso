<script lang="ts">
import Button from "../../ui/button.svelte";
import MenuPanel from "../../ui/menu/menu-panel.svelte";

type Props = {
    /** Like `@bob`. */
    handle: string;
    /** The "Block…" item. */
    opener: () => HTMLElement | undefined;
    oncancel: () => void;
    onblock: () => void;
};

let { handle, opener, oncancel, onblock }: Props = $props();
</script>

<MenuPanel
    title="Block {handle}?"
    description="They won't be able to follow you or see your posts, and you'll stop following each other."
    {opener}
>
    {#snippet actions()}
        <Button variant="ghost" data-keep-open onclick={oncancel}>Cancel</Button>
        <Button variant="danger" onclick={onblock}>Block</Button>
    {/snippet}
</MenuPanel>
