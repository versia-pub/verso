<!--
@component
The list's name at the top of its dialog, which is also the field that renames it.
-->
<script lang="ts">
import { listTitleLimit } from "../../api/mod.ts";

type Props = {
    /** The heading gets `{id}-title`, for the dialog to point at. */
    id: string;
    title: string;
    /** Renames the list, and resolves to whether the server took it. */
    onRename: (name: string) => Promise<boolean>;
};

let { id, title, onRename }: Props = $props();

let field = $state<HTMLInputElement>();
let name = $derived(title);

// Leaving the field and Enter both end here.
const onchange = async (): Promise<void> => {
    const next = name.trim();
    if (next === "" || next === title.trim()) {
        name = title;
        return;
    }

    const taken = await onRename(next);
    // Unless the viewer is already typing another.
    if (!taken && document.activeElement !== field) name = title;
};

const onkeydown = (event: KeyboardEvent): void => {
    if (event.isComposing) return;

    if (event.key === "Enter") field?.blur();

    // With nothing to undo, Escape closes the dialog.
    if (event.key === "Escape" && name !== title) {
        event.preventDefault();
        name = title;
    }
};
</script>

<h2 class="visually-hidden" id="{id}-title">{title}</h2>
<input
    bind:this={field}
    bind:value={name}
    class="input"
    dir="auto"
    aria-label="Name"
    autocomplete="off"
    enterkeyhint="done"
    maxlength={listTitleLimit}
    {onchange}
    {onkeydown}
/>
