<script lang="ts">
import Ban from "@lucide/svelte/icons/ban";
import Ellipsis from "@lucide/svelte/icons/ellipsis";
import ExternalLink from "@lucide/svelte/icons/external-link";
import NotebookPen from "@lucide/svelte/icons/notebook-pen";
import VolumeX from "@lucide/svelte/icons/volume-x";
import type { Account, Relationship } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "../../ui/menu/mod.ts";
import { originalUrl } from "../../ui/original.ts";
import BlockPanel from "../account/block-panel.svelte";
import ListsItem from "../account/lists-item.svelte";
import ListsPanel, { listsOf } from "../account/lists-panel.svelte";
import MutePanel from "../account/mute-panel.svelte";
import { profileMenu } from "./profile-menu.ts";

type Props = {
    account: Pick<Account, "id" | "acct" | "url">;
    relationship: Relationship;
    /** Whether to offer "Add note". */
    canAddNote?: boolean;
    /** Called when the viewer chooses "Add note". */
    onaddnote?: () => void;
};

let { account, relationship, canAddNote = false, onaddnote }: Props = $props();

const app = useApp();
const relationships = $derived(app.relationships);

const rows: { lists?: HTMLElement; mute?: HTMLElement; block?: HTMLElement } = {};
let view = $state<"menu" | "lists" | "mute" | "block">("menu");
let notifications = $state(true);
let seconds = $state(0);

const membership = $derived(
    app.client === undefined ? undefined : listsOf(app.client, account.id),
);
const original = $derived(originalUrl(account.url, location.origin));
const name = $derived(`@${account.acct}`);
const label = $derived(`More for ${name}`);
const items = $derived(profileMenu(relationship, name));

// It runs before the popover shows, so it never changes what is on screen as it fades out.
const onBeforeToggle = (event: ToggleEvent): void => {
    if (event.newState !== "open") return;

    view = "menu";
    notifications = true;
    seconds = 0;
};

const openLists = (): void => {
    if (membership === undefined) return;

    void membership.load();
    view = "lists";
};

const back = (): void => {
    view = "menu";
};
</script>

<Menu role="dialog">
    <MenuTrigger aria-label={label}>
        <Ellipsis size={20} aria-hidden="true" />
    </MenuTrigger>

    <MenuContent
        placement="below"
        pinned
        aria-label={label}
        style="--popover-width: 18rem"
        onbeforetoggle={onBeforeToggle}
    >
        {#if view === "menu"}
            {#if original !== undefined}
                <MenuItem href={original} target="_blank" rel="noopener noreferrer">
                    <ExternalLink size={20} aria-hidden="true" />
                    Open original
                </MenuItem>
                <MenuSeparator />
            {/if}
            {#if canAddNote}
                <MenuItem onclick={() => onaddnote?.()}>
                    <NotebookPen size={20} aria-hidden="true" />
                    Add note
                </MenuItem>
                <MenuSeparator />
            {/if}
            <ListsItem
                {@attach (row: HTMLElement) => {
                    rows.lists = row;
                }}
                choice={items.lists}
                onopen={openLists}
            />
            <MenuItem
                {@attach (row: HTMLElement) => {
                    rows.mute = row;
                }}
                data-keep-open={items.mute.action === "mute" ? "" : undefined}
                onclick={() => {
                    if (items.mute.action === "mute") view = "mute";
                    else {
                        void app.toasts.act(relationships?.unmute(account.id), items.mute.error);
                    }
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
                    else {
                        void app.toasts.act(relationships?.unblock(account.id), items.block.error);
                    }
                }}
            >
                <Ban size={20} aria-hidden="true" />
                {items.block.label}
            </MenuItem>
        {:else if view === "lists"}
            {#if membership !== undefined}
                <ListsPanel {membership} handle={name} opener={() => rows.lists} onback={back} />
            {/if}
        {:else if view === "mute"}
            <MutePanel
                handle={name}
                bind:notifications
                bind:seconds
                opener={() => rows.mute}
                oncancel={back}
                onmute={() =>
                void app.toasts.act(
                    relationships?.mute(account.id, { notifications, duration: seconds }),
                    items.mute.error,
                )}
            />
        {:else}
            <BlockPanel
                handle={name}
                opener={() => rows.block}
                oncancel={back}
                onblock={() =>
                void app.toasts.act(relationships?.block(account.id), items.block.error)}
            />
        {/if}
    </MenuContent>
</Menu>
