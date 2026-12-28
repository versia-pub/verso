<!--
@component
The foot of the list dialog: its two settings, then Delete list and Done.
-->
<script lang="ts">
import Trash from "@lucide/svelte/icons/trash-2";
import type { List } from "../../api/mod.ts";
import Button from "../../ui/button.svelte";
import { focusOnOpen } from "../../ui/dialog-focus.ts";
import Select from "../../ui/select.svelte";
import SettingsRow from "../../ui/settings/settings-row.svelte";
import Switch from "../../ui/switch.svelte";

const REPLIES: readonly { value: List["replies_policy"]; label: string }[] = [
    { value: "followed", label: "Anyone you follow" },
    { value: "list", label: "Members of the list" },
    { value: "none", label: "No one" },
];

type Props = {
    list: List;
    onReplies: (policy: List["replies_policy"]) => void;
    onExclusive: (exclusive: boolean) => void;
    onDelete: () => void;
    onDone: () => void;
};

let { list, onReplies, onExclusive, onDelete, onDone }: Props = $props();

let actions = $state<HTMLElement>();

/** Focuses Done as the dialog opens, or Close if Done is out of view. */
export const focusDone = (): void =>
    focusOnOpen(actions?.querySelector<HTMLElement>(".list-settings__done"));

const choose = (value: string): void => {
    const chosen = REPLIES.find((policy) => policy.value === value);
    if (chosen !== undefined) onReplies(chosen.value);
};
</script>

<div class="list-settings">
    <SettingsRow label="Replies to">
    {#snippet children(labelId)}
        <Select
            aria-labelledby={labelId}
            value={list.replies_policy}
            onchange={(event) => choose(event.currentTarget.value)}
        >
            {#each REPLIES as { value, label } (value)}
                <option {value}>{label}</option>
            {/each}
        </Select>
    {/snippet}
    </SettingsRow>
    <SettingsRow label="Also show in Home"
        description="Turn off to see their posts only in this list">
    {#snippet children(labelId, descriptionId)}
        <Switch
            checked={!list.exclusive}
            aria-labelledby={labelId}
            aria-describedby={descriptionId}
            onChange={(shown) => onExclusive(!shown)}
        />
    {/snippet}
    </SettingsRow>
</div>
<div class="form-foot list-settings__actions" bind:this={actions}>
    <!-- Focused first, as Safari doesn't, so that the question gives focus back here. -->
    <Button
        variant="ghost"
        class="list-settings__delete"
        onclick={(event) => {
            event.currentTarget.focus();
            onDelete();
        }}
    >
        <Trash size={16} aria-hidden="true" />
        Delete list
    </Button>
    <div class="form-foot__end">
        <Button variant="strong" class="list-settings__done" onclick={onDone}>Done</Button>
    </div>
</div>

<style>
@layer components {
    /* The dialog sets the gap where its window is short. */
    .list-settings > :global(.settings-row) {
        padding-block: var(--list-settings-gap, var(--space-4));
    }

    .list-settings__actions {
        margin-block-start: var(--list-settings-gap, var(--space-4));
    }

    /* Its icon, not its box, is on the dialog's inset. */
    .list-settings__actions > :global(.button.list-settings__delete) {
        margin-inline-start: calc(-1 * var(--space-3));
        color: var(--danger);
    }
}
</style>
