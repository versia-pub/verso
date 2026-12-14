<script lang="ts">
import Ban from "@lucide/svelte/icons/ban";
import Ellipsis from "@lucide/svelte/icons/ellipsis";
import NotebookPen from "@lucide/svelte/icons/notebook-pen";
import VolumeX from "@lucide/svelte/icons/volume-x";
import { tick } from "svelte";
import type { Account, Relationship } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import Checkbox from "../../ui/checkbox.svelte";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "../../ui/menu/mod.ts";
import { MUTE_DURATIONS, profileMenu } from "./profile-menu.ts";

type Props = {
    account: Pick<Account, "id" | "acct">;
    relationship: Relationship;
    /** Whether to offer "Add note". */
    canAddNote?: boolean;
    /** Called when the viewer chooses "Add note". */
    onaddnote?: () => void;
};

let { account, relationship, canAddNote = false, onaddnote }: Props = $props();

const app = useApp();
const id = $props.id();

const rows: { mute?: HTMLElement; block?: HTMLElement } = {};
let view = $state<"menu" | "mute" | "block">("menu");
let notifications = $state(true);
let seconds = $state(0);

const name = $derived(`@${account.acct}`);
const label = $derived(`More for ${name}`);
const items = $derived(profileMenu(relationship, name));

// The store shows the change at once and puts it back if the server refuses.
const run = (done: Promise<unknown> | undefined, error: string): void => {
    done?.catch(() => app.toasts.show(error, "error"));
};

// It runs before the popover shows, so it never changes what is on screen as it fades out.
const onBeforeToggle = (event: ToggleEvent): void => {
    if (event.newState !== "open") return;

    view = "menu";
    notifications = true;
    seconds = 0;
};

const back = async (from: "mute" | "block"): Promise<void> => {
    view = "menu";
    await tick();
    rows[from]?.focus();
};

// A panel starts with focus on its first control.
const focusFirst = (panel: HTMLElement): void => {
    panel.querySelector<HTMLElement>("input, button")?.focus();
};
</script>

<Menu role="dialog">
    <MenuTrigger aria-label={label}>
        <Ellipsis size={20} aria-hidden="true" />
    </MenuTrigger>

    <MenuContent
        placement="below"
        aria-label={label}
        style="--popover-width: 18rem"
        onbeforetoggle={onBeforeToggle}
    >
        {#if view === "menu"}
            {#if canAddNote}
                <MenuItem onclick={() => onaddnote?.()}>
                    <NotebookPen size={20} aria-hidden="true" />
                    Add note
                </MenuItem>
                <MenuSeparator />
            {/if}
            <MenuItem
                {@attach (row: HTMLElement) => {
                    rows.mute = row;
                }}
                data-keep-open={items.mute.action === "mute" ? "" : undefined}
                onclick={() => {
                    if (items.mute.action === "mute") view = "mute";
                    else run(app.relationships?.unmute(account.id), items.mute.error);
                }}
            >
                <VolumeX size={20} aria-hidden="true" />
                {items.mute.label}
            </MenuItem>
            <MenuItem
                danger
                {@attach (row: HTMLElement) => {
                    rows.block = row;
                }}
                data-keep-open={items.block.action === "block" ? "" : undefined}
                onclick={() => {
                    if (items.block.action === "block") view = "block";
                    else run(app.relationships?.unblock(account.id), items.block.error);
                }}
            >
                <Ban size={20} aria-hidden="true" />
                {items.block.label}
            </MenuItem>
        {:else if view === "mute"}
            <div class="profile-menu__panel" role="group" aria-labelledby="{id}-title"
                {@attach focusFirst}>
                <p class="profile-menu__title" id="{id}-title">Mute {name}?</p>
                <p class="profile-menu__text">You won't see their posts. They won't know.</p>
                <Checkbox checked={notifications} onChange={(value) => notifications = value}>
                    Hide notifications too
                </Checkbox>
                <div class="profile-menu__field">
                    <label class="profile-menu__label" for="{id}-duration">Duration</label>
                    <select id="{id}-duration" class="profile-menu__input" bind:value={seconds}>
                        {#each MUTE_DURATIONS as duration (duration.seconds)}
                            <option value={duration.seconds}>{duration.label}</option>
                        {/each}
                    </select>
                </div>
                <div class="profile-menu__actions">
                    <Button variant="ghost" data-keep-open onclick={() => back("mute")}>
                        Cancel
                    </Button>
                    <Button
                        variant="accent"
                        onclick={() =>
                        run(
                            app.relationships?.mute(account.id, { notifications, duration: seconds }),
                            items.mute.error,
                        )}
                    >
                        Mute
                    </Button>
                </div>
            </div>
        {:else}
            <div class="profile-menu__panel" role="group" aria-labelledby="{id}-title"
                {@attach focusFirst}>
                <p class="profile-menu__title" id="{id}-title">Block {name}?</p>
                <p class="profile-menu__text">
                    They won't be able to follow you or see your posts, and you'll stop following each
                    other.
                </p>
                <div class="profile-menu__actions">
                    <Button variant="ghost" data-keep-open onclick={() => back("block")}>
                        Cancel
                    </Button>
                    <Button
                        variant="danger"
                        onclick={() => run(app.relationships?.block(account.id), items.block.error)}
                    >
                        Block
                    </Button>
                </div>
            </div>
        {/if}
    </MenuContent>
</Menu>

<style>
@layer components {
    .profile-menu__panel {
        display: grid;
        gap: var(--space-2);
        padding: var(--space-2) var(--space-3);
    }

    .profile-menu__title {
        margin: 0;
        font-family: var(--font-display);
        font-size: var(--text-lg);
        font-weight: 700;
        overflow-wrap: anywhere;
    }

    .profile-menu__text {
        margin: 0;
        color: var(--muted);
        font-size: var(--text-meta);
    }

    .profile-menu__field {
        display: grid;
        gap: var(--space-1);
    }

    .profile-menu__label {
        color: var(--muted);
        font-size: var(--text-meta);
        font-weight: 600;
    }

    .profile-menu__input {
        box-sizing: border-box;
        inline-size: 100%;
        min-block-size: var(--size-target);
        padding-inline: var(--space-3);
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
        background: var(--surface);
        color: var(--text);
        font: inherit;
        font-size: var(--text-base);
    }

    .profile-menu__actions {
        display: flex;
        justify-content: flex-end;
        gap: var(--space-2);
        margin-block-start: var(--space-1);
    }
}
</style>
