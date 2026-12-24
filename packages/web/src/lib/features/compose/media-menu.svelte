<script lang="ts">
import Eye from "@lucide/svelte/icons/eye";
import Pencil from "@lucide/svelte/icons/pencil";
import Trash2 from "@lucide/svelte/icons/trash-2";
import { MenuContent, MenuItem, MenuSeparator } from "../../ui/menu/mod.ts";
import type { MediaAction } from "./media-labels.ts";

type Props = {
    /** Names the media it is for, like "Image 2". */
    label: string;
    /** Whether the media shows a preview image, which the preview needs. */
    previewable: boolean;
    onChoose: (action: MediaAction) => void;
};

let { label, previewable, onChoose }: Props = $props();
</script>

{#snippet item(action: MediaAction, text: string)}
    <MenuItem danger={action === "remove"} onclick={() => onChoose(action)}>
        {#if action === "edit"}
            <Pencil size={20} aria-hidden="true" />
        {:else if action === "preview"}
            <Eye size={20} aria-hidden="true" />
        {:else}
            <Trash2 size={20} aria-hidden="true" />
        {/if}
        {text}
    </MenuItem>
{/snippet}

<MenuContent placement="below" pinned aria-label={label} style="--popover-width: 14rem"
    data-no-drag>
    {@render item("edit", "Edit")}
    {#if previewable}
        {@render item("preview", "Preview")}
    {/if}
    <MenuSeparator />
    {@render item("remove", "Remove")}
</MenuContent>
