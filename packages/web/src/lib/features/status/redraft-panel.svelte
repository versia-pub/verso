<script lang="ts">
import Button from "../../ui/button.svelte";
import { MenuPanel } from "../../ui/menu/mod.ts";

type Props = {
    /** The item that opened it, which gets focus back when it goes. */
    opener: () => HTMLElement | undefined;
    oncancel: () => void;
    onredraft: () => void;
};

let { opener, oncancel, onredraft }: Props = $props();
</script>

<MenuPanel
    title="Delete and redraft this post?"
    description="Its likes, boosts and reactions go with it, but replies stay. The text and media open as a new draft."
    {opener}
>
    {#snippet actions()}
        <Button variant="ghost" data-keep-open onclick={oncancel}>Cancel</Button>
        <Button variant="danger" onclick={onredraft}>Delete and redraft</Button>
    {/snippet}
</MenuPanel>
