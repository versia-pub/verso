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
import AccountPanels from "../account/account-panels.svelte";
import ListsItem from "../account/lists-item.svelte";
import { listsOf } from "../account/lists-panel.svelte";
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
const rows: { lists?: HTMLElement; mute?: HTMLElement; block?: HTMLElement } = {};
let view = $state<"menu" | "lists" | "mute" | "block">("menu");

const membership = $derived(
    app.client && app.lists && listsOf(app.client, app.lists, account.id),
);
const original = $derived(originalUrl(account.url, location.origin));
const name = $derived(`@${account.acct}`);
const label = $derived(`More for ${name}`);
const items = $derived(profileMenu(relationship, name));

// It runs before the popover shows, so it never changes what is on screen as it fades out.
const onBeforeToggle = (event: ToggleEvent): void => {
    if (event.newState === "open") view = "menu";
};

const openLists = (): void => {
    if (membership === undefined) return;

    void membership.load();
    view = "lists";
};

const back = (): void => {
    view = "menu";
};

// Takes the account's id at once, as a Retry can come once the page has gone.
const act = (task: string, change: (id: string) => Promise<unknown> | undefined): void => {
    const { id } = account;

    void app.toasts.act(() => change(id), { what: task, id });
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
        onbeforetoggle={onBeforeToggle}
    >
        {#if view === "menu"}
            {#if original !== undefined}
                <MenuItem href={original} target="_blank" rel="noopener noreferrer">
                    <ExternalLink size={16} aria-hidden="true" />
                    Open original
                </MenuItem>
                <MenuSeparator />
            {/if}
            {#if canAddNote}
                <MenuItem onclick={() => onaddnote?.()}>
                    <NotebookPen size={16} aria-hidden="true" />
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
                    else act(items.mute.task, (id) => app.relationships?.unmute(id));
                }}
            >
                <VolumeX size={16} aria-hidden="true" />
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
                    else act(items.block.task, (id) => app.relationships?.unblock(id));
                }}
            >
                <Ban size={16} aria-hidden="true" />
                {items.block.label}
            </MenuItem>
        {:else}
            <AccountPanels
                panel={view}
                {membership}
                handle={name}
                {rows}
                onback={back}
                onmute={(mute) =>
                act(items.mute.task, (id) => app.relationships?.mute(id, mute))}
                onblock={() => act(items.block.task, (id) => app.relationships?.block(id))}
            />
        {/if}
    </MenuContent>
</Menu>
