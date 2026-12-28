<!--
@component
The field in the list dialog that renames the list.
-->
<script lang="ts">
import { listTitleLimit } from "../../api/mod.ts";

type Props = {
    title: string;
    /** Renames the list, and resolves to whether the server took it. */
    onRename: (name: string) => Promise<boolean>;
};

let { title, onRename }: Props = $props();

const id = $props.id();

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

<div class="field">
    <label class="field__label" for={id}>Name</label>
    <input
        bind:this={field}
        bind:value={name}
        {id}
        class="input"
        dir="auto"
        autocomplete="off"
        enterkeyhint="done"
        maxlength={listTitleLimit}
        {onchange}
        {onkeydown}
    />
</div>
