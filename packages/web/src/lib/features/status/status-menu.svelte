<script lang="ts">
import { goto } from "$app/navigation";
import { navigating } from "$app/state";
import type { AccountMute, Status } from "../../api/mod.ts";
import { hasEarlierEntry } from "../../app/back.ts";
import { deviceStore } from "../../session/stored.ts";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import { useMenu } from "../../ui/menu/menu-context.ts";
import { MenuContent, MenuPanel } from "../../ui/menu/mod.ts";
import { nameOf } from "../../ui/status/name.ts";
import BlockPanel from "../account/block-panel.svelte";
import ListsPanel, { listsOf } from "../account/lists-panel.svelte";
import MutePanel from "../account/mute-panel.svelte";
import { composeLimits } from "../compose/limits.ts";
import { deleteAndRedraft } from "../compose/redraft.ts";
import RedraftPanel from "./redraft-panel.svelte";
import {
    copy,
    copyResponse,
    finishDelete,
    openEdit,
    setConversationMuted,
    setPinned,
} from "./status-menu-actions.ts";
import StatusMenuItems from "./status-menu-items.svelte";
import {
    changeRelationship,
    confirmChoice,
    type RelationshipChoice,
    relationshipLoad,
} from "./status-menu-relationship.ts";
import { type ItemId, statusMenu, strangerMenu } from "./status-menu.ts";

type Props = {
    status: Status;
    /** Whether it is the post the page is about, which deleting leaves. */
    focal?: boolean;
};

let { status, focal = false }: Props = $props();

const app = useApp();
const dropdown = useMenu();

const rows: Partial<Record<ItemId, HTMLElement>> = {};
// A feed has many posts, so nothing is rendered until the first opening.
let view = $state<"unopened" | "menu" | "lists" | "mute" | "block" | "delete" | "redraft">(
    "unopened",
);
// Whether fetching the relationship failed on the last opening.
let failed = $state(false);
let notifications = $state(true);
let seconds = $state(0);

const post = $derived(status.reblog ?? status);
const authorId = $derived(post.account.id);
const handle = $derived(`@${post.account.acct}`);
const menu = $derived(
    statusMenu(
        status,
        {
            id: app.actions === undefined ? undefined : app.session.currentId,
            account: app.session.account,
        },
        app.store?.relationship(authorId),
        location.origin,
        failed,
    ),
);
const load = $derived(
    app.store && app.client &&
        relationshipLoad(authorId, app.store.store, app.client.accounts),
);

const membership = $derived(app.client && listsOf(app.client, authorId));

// It runs before the popover shows, so it never changes what is on screen as it fades out.
const onBeforeToggle = (event: ToggleEvent): void => {
    if (event.newState !== "open") return;

    view = "menu";
    notifications = true;
    seconds = 0;
    failed = false;
    if (menu.others === undefined || load === undefined) return;

    const error = `Couldn't load your relationship with ${handle}. Try again.`;
    void app.toasts.act(load(), error).then((loaded) => failed = !loaded);
};

const back = (): void => {
    view = "menu";
};

const change = (choice: RelationshipChoice, mute?: AccountMute): Promise<void> | undefined => {
    const { relationships, store, toasts } = app;
    if (relationships === undefined || store === undefined) return undefined;

    const context = { relationships, store: store.store, toasts };

    return changeRelationship(choice, { id: authorId, handle }, context, mute);
};

// For a mute or block chosen after the fetch failed, which fetches again first.
const changeOnceLoaded = (
    choice: "mute" | "block",
    error: string,
    mute?: AccountMute,
): void => {
    if (load === undefined) return;

    void confirmChoice(load, async () => await change(choice, mute), error, app.toasts);
};

// A dialog returns focus to what had it, and Safari doesn't focus a clicked button.
const closeForDialog = (): void => {
    dropdown.focusTrigger();
    document.getElementById(dropdown.id)?.hidePopover();
};

const report = (): void => {
    closeForDialog();
    app.report.open({ account: post.account, post });
};

const edit = (): void => {
    const { client, store, composer, toasts, session } = app;
    const accountId = session.currentId;
    if (client === undefined || store === undefined || accountId === undefined) return;

    closeForDialog();
    void openEdit(post.id, {
        client,
        accountId,
        currentId: () => session.currentId,
        store: store.store,
        composer,
        toasts,
    });
};

const leave = (): void => {
    if (hasEarlierEntry(globalThis.navigation?.currentEntry?.index)) history.back();
    else void goto("/");
};

const goBack = async (): Promise<void> => {
    const popped = new Promise((resolve) => addEventListener("popstate", resolve, { once: true }));
    history.back();
    await popped;
    // Kit sets `navigating` a few microtasks after the event.
    await new Promise((resolve) => setTimeout(resolve));
    await navigating.complete;
};

// Resolves once the page behind is shown, as a navigation blurs whatever has focus until then.
const leaveForComposer = (): Promise<void> => {
    const { navigation } = globalThis;
    const behind = navigation?.entries()[(navigation.currentEntry?.index ?? 0) - 1];

    // Going back to another document would unload this one before the composer opens.
    // It rejects if another navigation takes its place, which leaves the page too.
    return (behind?.sameDocument ? goBack() : goto("/")).catch(() => {});
};

const remove = (): void => {
    if (app.actions === undefined) return;

    void finishDelete(app.actions.delete(post.id), {
        toasts: app.toasts,
        focal,
        path: () => location.pathname,
        leave,
    });
};

const redraft = (): void => {
    const { actions, client, store, composer, toasts, session, instance } = app;
    const accountId = session.currentId;
    if (!actions || !client || !store || accountId === undefined) return;

    void deleteAndRedraft(post.id, {
        client,
        accountId,
        currentId: () => session.currentId,
        limits: composeLimits(instance),
        device: deviceStore(),
        actions,
        store: store.store,
        composer,
        toasts,
        focal,
        path: () => location.pathname,
        leave: leaveForComposer,
    });
};

const chooseOther = (id: "follow" | "mute" | "block"): void => {
    const { others } = menu;
    if (others === undefined) return;

    if (id === "mute" && others.mute.action === "mute") view = "mute";
    else if (id === "block" && others.block.action === "block") view = "block";
    else {
        const { action, error } = others[id];
        void app.toasts.act(change(action), error);
    }
};

// Synchronous, as a browser only lets a click write to the clipboard.
const choose = (id: ItemId): void => {
    const { actions, client, store, toasts } = app;

    switch (id) {
        case "follow":
        case "mute":
        case "block":
            chooseOther(id);
            break;
        case "lists":
            void membership?.load();
            view = "lists";
            break;
        case "link":
        case "text":
            void copy(id, menu[id], navigator.clipboard, toasts);
            break;
        case "originalLink":
            void copy(id, menu.originalLink ?? "", navigator.clipboard, toasts);
            break;
        case "response":
            if (client === undefined) break;
            void copyResponse(
                post.id,
                (statusId) => client.statuses.getRaw(statusId),
                navigator.clipboard,
                toasts,
            );
            break;
        case "conversation":
            if (actions === undefined) break;
            void setConversationMuted(post.id, !post.muted, actions, toasts);
            break;
        case "pin":
            if (actions === undefined || store === undefined) break;
            void setPinned(post, !post.pinned, actions, store.store, toasts);
            break;
        case "report":
            report();
            break;
        case "edit":
            edit();
            break;
        case "redraft":
        case "delete":
            view = id;
            break;
        case "original":
            // The item is a link.
            break;
    }
};
</script>

<MenuContent
    placement="below"
    align="end"
    pinned
    aria-label="More for post by {nameOf(post.account)}"
    style="--popover-width: 19rem"
    onbeforetoggle={onBeforeToggle}
>
    {#if view === "menu"}
        <StatusMenuItems groups={menu.groups} lists={menu.others?.lists} {rows} onchoose={choose} />
    {:else if view === "lists"}
        {#if membership !== undefined}
            <ListsPanel {membership} {handle} opener={() => rows.lists} onback={back} />
        {/if}
    {:else if view === "mute"}
        <MutePanel
            {handle}
            bind:notifications
            bind:seconds
            opener={() => rows.mute}
            oncancel={back}
            onmute={() =>
            changeOnceLoaded("mute", strangerMenu(handle).mute.error, {
                notifications,
                duration: seconds,
            })}
        />
    {:else if view === "block"}
        <BlockPanel
            {handle}
            opener={() => rows.block}
            oncancel={back}
            onblock={() => changeOnceLoaded("block", strangerMenu(handle).block.error)}
        />
    {:else if view === "delete"}
        <MenuPanel
            title="Delete this post?"
            description="You can't undo this, and other servers may keep a copy."
            opener={() => rows.delete}
        >
            {#snippet actions()}
                <Button variant="ghost" data-keep-open onclick={back}>Cancel</Button>
                <Button variant="danger" onclick={remove}>Delete</Button>
            {/snippet}
        </MenuPanel>
    {:else if view === "redraft"}
        <RedraftPanel opener={() => rows.redraft} oncancel={back} onredraft={redraft} />
    {/if}
</MenuContent>
