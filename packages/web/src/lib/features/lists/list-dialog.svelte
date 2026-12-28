<!--
@component
Makes a list, changes one and deletes it. Changes are saved as they are made.
-->
<script lang="ts">
import { tick, untrack } from "svelte";
import { afterNavigate, goto } from "$app/navigation";
import { page } from "$app/state";
import type { List, ListUpdate } from "../../api/mod.ts";
import { useApp } from "../../ui/app-context.ts";
import Button from "../../ui/button.svelte";
import { dialogClosing } from "../../ui/dialog-closing.svelte.ts";
import DialogFrame from "../../ui/dialog-frame.svelte";
import Modal from "../../ui/modal.svelte";
import SearchBox from "../../ui/search-box.svelte";
import { clip } from "../../ui/status/plain-text.ts";
import ListDelete from "./list-delete.svelte";
import { type ListChange, ListFeedChanges } from "./list-feeds.ts";
import ListNameForm from "./list-name-form.svelte";
import ListPeople from "./list-people.svelte";
import ListRenameField from "./list-rename-field.svelte";
import ListSettings from "./list-settings.svelte";
import type { ListTarget } from "./list-target.ts";
import { listHref } from "./names.ts";
import { notMade } from "./not-made.ts";
import { PeopleSearch } from "./people-search.svelte.ts";

type Props = {
    target: ListTarget;
    /** Called once it has closed and faded out. */
    onClose: () => void;
};

let { target, onClose }: Props = $props();

const app = useApp();
const id = $props.id();
// One account's, which the dialog closes with.
const { lists, store, client } = app;
const search = client && store && new PeopleSearch(client, store);
const feeds = new ListFeedChanges();

/** The list on show, once there is one. */
let listId = $state(untrack(() => target.id));
/** Which question before deleting it is up, or 0. A new one can come while the last fades out. */
let asking = $state(0);
/** What is typed for a new list. */
let name = $state("");
let sending = $state(false);
let removing = $state(false);
let opened = $state(false);
/** Whether this dialog made the list, whose page then comes after it. */
let made = false;
/** Whether it closes because the viewer went to another page. */
let left = false;

const found = $derived(listId === undefined ? undefined : lists?.find(listId));
// The last one stays on show while the dialog fades out.
let list = $state.raw<List>();
$effect.pre(() => {
    if (found !== undefined) list = found;
});

const members = $derived(listId === undefined ? undefined : lists?.members(listId));

let dialog = $state<HTMLDialogElement>();
let nameForm = $state<ReturnType<typeof ListNameForm>>();
let settings = $state<ReturnType<typeof ListSettings>>();
let searchField = $state<HTMLInputElement>();
let question = $state<ReturnType<typeof ListDelete>>();
const closing = dialogClosing(() => dialog, () => onClose());
const { closed } = closing;

// The question first, as focus can't leave it while it is open.
const close = (): void => {
    question?.close();
    closing.close();
};

$effect(() => () => search?.stop());

$effect(() => {
    const gone = lists === undefined || (listId !== undefined && found === undefined);
    if (!gone || removing) return;

    // One that never opened gets no close event.
    untrack(() => (opened ? close() : onClose()));
});

// The media viewer's entry keeps the path.
afterNavigate(({ from, to }) => {
    if (from?.url == null || from.url.pathname === to?.url?.pathname) return;

    left = true;
    close();
});

const onOpen = (): void => {
    opened = true;
    if (listId === undefined) nameForm?.focus();
    else if (target.addPeople) searchField?.focus();
    // Not the search, so that a phone's keyboard stays away.
    else settings?.focusDone();
};

const held = (): boolean => listId === undefined && name.trim() !== "";

const onDialogClose = (): void => {
    void closed();
    if (lists === undefined || store === undefined || listId === undefined) return;

    const shown = listId;
    void feeds.reload(shown, () => lists.find(shown), store.store);
    if (made && !left && lists.find(shown) !== undefined) void goto(listHref(shown));
};

/** Waits for a change, and shows why the server refused it. Resolves to whether it took it. */
const attempt = async (
    sent: Promise<unknown>,
    failureOf: (thrown: unknown) => string,
): Promise<boolean> => {
    try {
        await sent;
    } catch (thrown) {
        app.toasts.show(failureOf(thrown), "error");

        return false;
    }

    return true;
};

const make = async (title: string): Promise<void> => {
    if (lists === undefined) return;

    sending = true;
    const sent = lists.create({ title });
    const taken = await attempt(
        sent,
        notMade,
    );
    if (!taken) {
        sending = false;
        return;
    }

    const { id: madeId } = await sent;
    // Lists that were never loaded don't take the new one.
    if (lists.find(madeId) === undefined) await lists.lookFor(madeId);
    if (closing.gone || !dialog?.open) return;

    // Its page says that the lists couldn't be loaded.
    if (lists.find(madeId) === undefined) {
        close();
        void goto(listHref(madeId));

        return;
    }

    made = true;
    listId = madeId;
    await tick();
    searchField?.focus();
};

const change = (changes: ListUpdate, kind: ListChange, setting: string): void => {
    if (lists === undefined || listId === undefined) return;

    const sent = lists.update(listId, changes);
    feeds.note(kind, sent);
    void attempt(sent, () => `Couldn't change ${setting}. Try again.`);
};

const rename = async (title: string): Promise<boolean> => {
    if (lists === undefined || listId === undefined) return false;

    return await attempt(
        lists.update(listId, { title }),
        () => "Couldn't rename the list. Try again.",
    );
};

const changeMembers = (sent: Promise<void>, message: string): void => {
    feeds.note("members", sent);
    void attempt(sent, () => message);
};

const remove = async (): Promise<void> => {
    if (lists === undefined || list === undefined || removing) return;

    const { id: gone, title, exclusive } = list;
    removing = true;
    const sent = lists.remove(gone);
    // Its members go back to Home.
    if (exclusive) feeds.note("exclusive", sent);
    if (!await attempt(sent, () => "Couldn't delete the list. Try again.")) {
        removing = false;
        return;
    }

    const onItsPage = page.url.pathname === listHref(gone);
    close();
    if (onItsPage) void goto("/lists", { replaceState: true });
    // After closing, as the dialog's list goes with it.
    app.toasts.show(`${clip(title, 40)} deleted`);
};
</script>

<Modal
    kind="sheet"
    bind:element={dialog}
    open
    class={["list-dialog", { "list-dialog--edit": listId !== undefined }]}
    aria-labelledby="{id}-title"
    aria-describedby={listId === undefined ? `${id}-intro` : undefined}
    {onOpen}
    {held}
    onclose={onDialogClose}
>
    {#if listId === undefined}
        <DialogFrame {id} title="New list" intro="Only you can see it." onClose={close}>
            <ListNameForm
                bind:this={nameForm}
                bind:value={name}
                id="{id}-form"
                {sending}
                onSubmit={(title) => void make(title)}
            />

            {#snippet footer()}
                <div class="form-foot">
                    <div class="form-foot__end">
                        <Button variant="ghost" onclick={close}>Cancel</Button>
                        <Button
                            variant="strong"
                            type="submit"
                            form="{id}-form"
                            aria-disabled={sending}
                        >
                            Create list
                        </Button>
                    </div>
                </div>
            {/snippet}
        </DialogFrame>
    {:else if list !== undefined && members !== undefined && search !== undefined}
        <DialogFrame {id} title="Edit list" onClose={close}>
            {#snippet picture()}
                <div class="list-dialog__fields">
                    <ListRenameField title={list?.title ?? ""} onRename={rename} />
                    <div class="field" role="group" aria-labelledby="{id}-members">
                        <span class="field__label" id="{id}-members">Members</span>
                        <SearchBox
                            bind:field={searchField}
                            value={search.text}
                            label="Add people you follow"
                            onInput={(text) => (search.text = text)}
                        />
                    </div>
                </div>
            {/snippet}

            <!-- Once open, so that a screen reader hears what arrives in its status. -->
            {#if opened}
                <ListPeople
                    {members}
                    {search}
                    onChange={changeMembers}
                    onEmptied={() => searchField?.focus()}
                    onMissing={() => void lists?.task.run()}
                />
            {/if}

            {#snippet footer()}
                {#if list !== undefined}
                    <ListSettings
                        bind:this={settings}
                        {list}
                        onReplies={(replies_policy) => change({ replies_policy }, "replies", "which replies show")}
                        onExclusive={(exclusive) => change({ exclusive }, "exclusive", "whether their posts show in Home")}
                        onDelete={() => (asking += 1)}
                        onDone={close}
                    />
                {/if}
            {/snippet}
        </DialogFrame>

        {#if asking > 0}
            {#key asking}
                <ListDelete
                    bind:this={question}
                    name={list.title}
                    busy={removing}
                    onDelete={() => void remove()}
                    onClose={() => (asking = 0)}
                />
            {/key}
        {/if}
    {/if}
</Modal>

<style>
@layer components {
    :global(.modal.list-dialog) {
        --modal-width: var(--width-lg);
    }

    /* Only as tall as they need. */
    :global(.modal.list-dialog:not(.list-dialog--edit)) {
        --dialog-body-min: max-content;
    }

    /* One height, whatever the body holds. A short window keeps some of the people in view. */
    :global(.modal.list-dialog--edit) {
        --modal-width: var(--width-xl);
        --dialog-body-min: 5rem;

        height: min(40rem, 100dvh - 2 * var(--space-5));
    }

    :global(.modal.list-dialog--edit > .dialog-frame) {
        flex: 1;
        grid-template: "header" auto "picture" auto "body" 1fr "footer" auto / minmax(0, 1fr);
    }

    .list-dialog__fields {
        grid-area: picture;
        display: grid;
        grid-template-columns: minmax(0, 1fr);
        gap: var(--space-4);
        padding: var(--space-1) var(--dialog-inset) var(--space-3);
    }

    /* Closer together, so that Done, which has focus, is in view. */
    @media (height < 40em) {
        :global(.modal.list-dialog--edit) {
            --dialog-body-min: 3.5rem;
            --list-settings-gap: var(--space-2);
        }

        .list-dialog__fields {
            gap: var(--space-3);
        }
    }

    /* As tall as a sheet may be, so the search is well above the keyboard. */
    @media (width < 43.75em) {
        :global(.modal.list-dialog--edit) {
            height: calc(100dvh - var(--space-6) - env(safe-area-inset-top));
        }
    }
}
</style>
