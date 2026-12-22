<script lang="ts">
import Captions from "@lucide/svelte/icons/captions";
import Crosshair from "@lucide/svelte/icons/crosshair";
import Eye from "@lucide/svelte/icons/eye";
import Trash2 from "@lucide/svelte/icons/trash-2";
import { MenuContent, MenuItem, MenuSeparator } from "../../ui/menu/mod.ts";
import type { MediaDialogKind } from "./media-labels.ts";

type Props = {
    /** Names the media it is for, like "Image 2". */
    label: string;
    /** Whether the media has a description. */
    described: boolean;
    /** Whether the media shows a preview image, which the focus point and the preview need. */
    previewable: boolean;
    onChoose: (action: MediaDialogKind | "remove") => void;
};

let { label, described, previewable, onChoose }: Props = $props();
</script>

{#snippet item(action: MediaDialogKind | "remove", text: string)}
    <MenuItem danger={action === "remove"} onclick={() => onChoose(action)}>
        {#if action === "description"}
            <Captions size={20} aria-hidden="true" />
        {:else if action === "focus"}
            <Crosshair size={20} aria-hidden="true" />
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
    {@render item("description", described ? "Edit description" : "Add description")}
    {#if previewable}
        {@render item("focus", "Set focus point")}
        {@render item("preview", "Preview")}
    {/if}
    <MenuSeparator />
    {@render item("remove", "Remove")}
</MenuContent>
