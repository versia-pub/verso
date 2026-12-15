<script lang="ts">
import Ban from "@lucide/svelte/icons/ban";
import Ellipsis from "@lucide/svelte/icons/ellipsis";
import ExternalLink from "@lucide/svelte/icons/external-link";
import ListPlus from "@lucide/svelte/icons/list-plus";
import NotebookPen from "@lucide/svelte/icons/notebook-pen";
import VolumeX from "@lucide/svelte/icons/volume-x";
import type { Account, Client, List, Relationship } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import Checkbox from "../../ui/checkbox.svelte";
import { keepFocus } from "../../ui/keep-focus.ts";
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from "../../ui/menu/mod.ts";
import LoadState from "../../ui/load-state.svelte";
import { originalUrl } from "../../ui/original.ts";
import { ListMembership, type ListMembershipApi } from "./list-membership.svelte.ts";
import { listError, MUTE_DURATIONS, profileMenu } from "./profile-menu.ts";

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
const id = $props.id();

const rows: { lists?: HTMLElement; mute?: HTMLElement; block?: HTMLElement } = {};
let view = $state<"menu" | "lists" | "mute" | "block">("menu");
let notifications = $state(true);
let seconds = $state(0);

const listApi = (client: Client): ListMembershipApi => ({
    lists: () => client.lists.list(),
    accountLists: (accountId) => client.accounts.lists(accountId),
    add: (listId, accountId) => client.lists.addAccounts(listId, [accountId]),
    remove: (listId, accountId) => client.lists.removeAccounts(listId, [accountId]),
});

const membership = $derived(
    app.client === undefined ? undefined : new ListMembership(listApi(app.client), account.id),
);
const original = $derived(originalUrl(account.url, location.origin));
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

const openLists = (): void => {
    if (membership === undefined) return;

    void membership.load();
    view = "lists";
};

const toggle = (list: List): void => {
    run(membership?.toggle(list.id), listError(!membership?.has(list.id), name, list.title));
};

const back = (): void => {
    view = "menu";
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
            <MenuItem
                {@attach (row: HTMLElement) => {
                    rows.lists = row;
                }}
                aria-disabled={items.lists.enabled ? undefined : "true"}
                aria-describedby={items.lists.hint === undefined ? undefined : `${id}-lists-hint`}
                data-keep-open={items.lists.enabled ? "" : undefined}
                onclick={() => {
                    if (items.lists.enabled) openLists();
                }}
            >
                <ListPlus size={20} aria-hidden="true" />
                <span class="profile-menu__item-text">
                    {items.lists.label}
                    {#if items.lists.hint !== undefined}
                        <span class="profile-menu__hint" id="{id}-lists-hint" aria-hidden="true">
                            {items.lists.hint}
                        </span>
                    {/if}
                </span>
            </MenuItem>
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
        {:else if view === "lists"}
            <div class="profile-menu__panel" role="group" aria-labelledby="{id}-title"
                {@attach focusFirst}
                {@attach keepFocus(() => rows.lists)}>
                <p class="profile-menu__title" id="{id}-title">Lists</p>
                {#if membership !== undefined}
                    <!-- Not a grid item of the panel, so the empty region adds no gap. -->
                    <div>
                        <LoadState
                            task={membership.task}
                            loading="Loading lists…"
                            failed="Couldn't load your lists."
                            data-keep-open
                        />
                        {#if membership.task.status === "ready" || membership.lists.length > 0}
                            <div class="profile-menu__body">
                                {#if membership.lists.length === 0}
                                    <p class="profile-menu__text">You have no lists yet.</p>
                                    <a href="/lists">Make one on the Lists page</a>
                                {:else}
                                    <div class="profile-menu__lists">
                                        {#each membership.lists as list (list.id)}
                                            <Checkbox
                                                checked={membership.has(list.id)}
                                                onChange={() => toggle(list)}
                                                onclick={(event) => {
                                                    // A change on its way would leave the box out of step with the lists.
                                                    if (membership?.pending(list.id)) event.preventDefault();
                                                }}
                                            >
                                                <span class="profile-menu__list-title">{list.title}</span>
                                            </Checkbox>
                                        {/each}
                                    </div>
                                {/if}
                            </div>
                        {/if}
                    </div>
                {/if}
                <div class="profile-menu__actions">
                    <Button
                        variant="ghost"
                        data-keep-open
                        onclick={back}
                    >
                        Back
                    </Button>
                </div>
            </div>
        {:else if view === "mute"}
            <div class="profile-menu__panel" role="group" aria-labelledby="{id}-title"
                {@attach focusFirst}
                {@attach keepFocus(() => rows.mute)}>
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
                    <Button variant="ghost" data-keep-open onclick={back}>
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
                {@attach focusFirst}
                {@attach keepFocus(() => rows.block)}>
                <p class="profile-menu__title" id="{id}-title">Block {name}?</p>
                <p class="profile-menu__text">
                    They won't be able to follow you or see your posts, and you'll stop following each
                    other.
                </p>
                <div class="profile-menu__actions">
                    <Button variant="ghost" data-keep-open onclick={back}>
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
/* Registered so the lists' scroll fade can animate it. */
@property --profile-menu-fade {
    syntax: "<length>";
    inherits: false;
    initial-value: 0px;
}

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

    .profile-menu__body {
        display: grid;
        gap: var(--space-2);
    }

    .profile-menu__item-text {
        display: grid;
        min-inline-size: 0;
    }

    .profile-menu__hint {
        color: var(--muted);
        font-size: var(--text-meta);
        font-weight: 400;
    }

    .profile-menu__lists {
        --profile-menu-fade-size: var(--space-6);

        max-block-size: 16rem;
        overflow: auto;
        overscroll-behavior: contain;

        /* Without overflow the timeline is inactive, so the fade stays at 0 and nothing fades. */
        @supports (animation-timeline: scroll()) {
            mask-image: linear-gradient(
                to bottom,
                #000 calc(100% - var(--profile-menu-fade)),
                transparent
            );
            animation: profile-menu-fade linear both;
            animation-timeline: scroll(self);
        }
    }

    @keyframes profile-menu-fade {
        from,
        90% {
            --profile-menu-fade: var(--profile-menu-fade-size);
        }

        to {
            --profile-menu-fade: 0px;
        }
    }

    .profile-menu__list-title {
        overflow-wrap: anywhere;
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
