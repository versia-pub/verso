<!--
@component
The foot of the list dialog: its two settings on a card, then Delete list and Done.
-->
<script lang="ts">
import Trash from "@lucide/svelte/icons/trash-2";
import type { List } from "../../api/mod.ts";
import Button from "../../ui/button.svelte";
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

export const focusDelete = (): void => actions?.querySelector("button")?.focus();

export const focusDone = (): void =>
    actions?.querySelector<HTMLElement>(".list-settings__done")?.focus({ preventScroll: true });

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
    <SettingsRow
        label="Hide from Home"
        description={list.exclusive
        ? "Their posts show only in this list"
        : "Their posts also show in Home"}
    >
        {#snippet children(labelId, descriptionId)}
            <Switch
                checked={list.exclusive}
                aria-labelledby={labelId}
                aria-describedby={descriptionId}
                onChange={onExclusive}
            />
        {/snippet}
    </SettingsRow>
</div>
<div class="list-settings__actions" bind:this={actions}>
    <Button variant="ghost" class="list-settings__delete" onclick={onDelete}>
        <Trash size={20} aria-hidden="true" />
        Delete list…
    </Button>
    <Button variant="soft" class="list-settings__done" onclick={onDone}>Done</Button>
</div>

<style>
@layer components {
    .list-settings {
        /* As wide as Delete's own padding, so its icon is under the labels. */
        padding: var(--space-1) var(--space-3);
        border-radius: var(--radius-lg);
        background: var(--soft);
    }

    /* The rows' own 16px leaves too little of a phone's sheet for the people. */
    .list-settings > :global(.settings-row) {
        padding-block: var(--space-2);
    }

    /* Quieter than on a settings page, as the people come first. */
    .list-settings :global(.settings-row__label) {
        font-family: var(--font-body);
        font-size: var(--text-md);
        font-weight: 600;
    }

    .list-settings :global(.settings-row__description) {
        margin-block-start: 0;
    }

    .list-settings__actions {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: var(--space-2);
        margin-block-start: var(--space-3);
    }

    .list-settings__actions > :global(.button.list-settings__delete) {
        color: var(--danger);
    }
}
</style>
