<script lang="ts">
import Ban from "@lucide/svelte/icons/ban";
import Bell from "@lucide/svelte/icons/bell";
import BellOff from "@lucide/svelte/icons/bell-off";
import Braces from "@lucide/svelte/icons/braces";
import Copy from "@lucide/svelte/icons/copy";
import ExternalLink from "@lucide/svelte/icons/external-link";
import FilePenLine from "@lucide/svelte/icons/file-pen-line";
import Flag from "@lucide/svelte/icons/flag";
import Link from "@lucide/svelte/icons/link";
import Link2 from "@lucide/svelte/icons/link-2";
import Pin from "@lucide/svelte/icons/pin";
import Pencil from "@lucide/svelte/icons/pencil";
import PinOff from "@lucide/svelte/icons/pin-off";
import Trash2 from "@lucide/svelte/icons/trash-2";
import UserMinus from "@lucide/svelte/icons/user-minus";
import UserPlus from "@lucide/svelte/icons/user-plus";
import VolumeX from "@lucide/svelte/icons/volume-x";
import type { Attachment } from "svelte/attachments";
import { MenuItem, MenuSeparator } from "../../ui/menu/mod.ts";
import ListsItem from "../account/lists-item.svelte";
import type { ListsChoice } from "../profile/profile-menu.ts";
import type { ItemId, MenuEntry } from "./status-menu.ts";

type Props = {
    groups: readonly (readonly MenuEntry[])[];
    /** For the "Add to list…" item, when the groups have one. */
    lists: ListsChoice | undefined;
    /** Filled with each item's element, for a panel to give focus back to. */
    rows: Partial<Record<ItemId, HTMLElement>>;
    onchoose: (id: ItemId) => void;
};

let { groups, lists, rows, onchoose }: Props = $props();

const ICONS: Record<Exclude<ItemId, "lists">, typeof Link> = {
    follow: UserPlus,
    link: Link,
    originalLink: Link2,
    original: ExternalLink,
    text: Copy,
    response: Braces,
    conversation: BellOff,
    pin: Pin,
    mute: VolumeX,
    block: Ban,
    report: Flag,
    edit: Pencil,
    redraft: FilePenLine,
    delete: Trash2,
};
const UNDO_ICONS: Partial<Record<ItemId, typeof Link>> = {
    follow: UserMinus,
    conversation: Bell,
    pin: PinOff,
};

const row = (id: ItemId): Attachment<HTMLElement> => (element) => {
    rows[id] = element;
};
</script>

{#each groups as group, index (group[0]?.id)}
    {#if index > 0}
        <MenuSeparator />
    {/if}
    {#each group as entry (entry.id)}
        {#if entry.id === "lists"}
            {#if lists !== undefined}
                <ListsItem {@attach row("lists")} choice={lists} onopen={() => onchoose("lists")} />
            {/if}
        {:else}
            {@const Icon = (entry.undoes ? UNDO_ICONS[entry.id] : undefined) ?? ICONS[entry.id]}
            <MenuItem
    {@attach row(entry.id)}
    danger={entry.danger}
    href={entry.href}
    target={entry.href === undefined ? undefined : "_blank"}
    rel={entry.href === undefined ? undefined : "noopener noreferrer"}
    aria-disabled={entry.disabled ? "true" : undefined}
    data-keep-open={entry.asks ? "" : undefined}
    onclick={() => {
                    if (!entry.disabled) onchoose(entry.id);
                }}
>
                <Icon size={20} aria-hidden="true" />
                {entry.label}
            </MenuItem>
        {/if}
    {/each}
{/each}
