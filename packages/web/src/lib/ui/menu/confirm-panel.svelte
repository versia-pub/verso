<script lang="ts">
import Button from "../button.svelte";
import MenuPanel from "./menu-panel.svelte";

type Props = {
    title: string;
    description: string;
    /** The words on the button that goes ahead. */
    label: string;
    /** The item that opened the panel, which gets focus back when the panel goes. */
    opener: () => HTMLElement | undefined;
    oncancel: () => void;
    onconfirm: () => void;
};

let { title, description, label, opener, oncancel, onconfirm }: Props = $props();
</script>

<MenuPanel {title} {description} {opener}>
    {#snippet actions()}
        <Button variant="ghost" data-keep-open onclick={oncancel}>Cancel</Button>
        <Button variant="danger" onclick={onconfirm}>{label}</Button>
    {/snippet}
</MenuPanel>
