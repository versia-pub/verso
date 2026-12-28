/**
 * Saves the edit of a published status, keeping its draft on the device until the server has it.
 * @module
 */
import type { Client, Status } from "../../api/mod.ts";
import { failureReason } from "../../app/outbox.svelte.ts";
import type { KeyValueStore } from "../../session/context.ts";
import type { Store } from "../../store/store.ts";
import type { App } from "../../ui/app-context.ts";
import {
    deleteUnlessChanged,
    type Draft,
    notKeptMessage,
    notRemovedMessage,
    saveDraft,
    storedAt,
} from "./drafts.ts";
import { toStatusUpdate, trackSave } from "./edit.ts";

/** What saving an edit reads of the app. */
export type SaveEditApp = {
    readonly session: Pick<App["session"], "currentId">;
    readonly toasts: Pick<App["toasts"], "show">;
    /** The current account's store. */
    readonly store: { readonly store: Pick<Store, "addStatus"> } | undefined;
};

/** What an edit is saved with. */
export type SaveEditOptions = {
    readonly app: SaveEditApp;
    /** Where the draft is kept until the server takes it. */
    readonly store: KeyValueStore;
    /** The account that posted the status. */
    readonly accountId: string;
    /** That account's client. */
    readonly client: Client;
    /** The status the draft edits. */
    readonly statusId: string;
    /** Whether the composer has closed, so a failure has to say where the changes are. */
    readonly closed: () => boolean;
};

/** Saves `draft` over its status, says how it went, and returns whether the server took it. */
export const saveEdit = async (draft: Draft, options: SaveEditOptions): Promise<boolean> => {
    const { app, store, accountId, client, statusId, closed } = options;
    const { session, toasts } = app;
    let stored = false;

    try {
        saveDraft(store, accountId, draft);
        stored = true;
    } catch {
        toasts.show(notKeptMessage, "error");
    }
    // This save, or the older one that stays if it failed.
    const version = storedAt(store, accountId, draft.id);
    let status: Status;

    try {
        status = await trackSave(statusId, client.statuses.edit(statusId, toStatusUpdate(draft)));
    } catch (error) {
        const where = closed() && stored ? " They're in Drafts." : "";
        // The open composer has its own button. With nothing stored, a newer save can't be told.
        const retry = closed() && version !== undefined
            ? {
                label: "Retry",
                run: (): void => {
                    // A draft saved since is newer than this one.
                    if (storedAt(store, accountId, draft.id) !== version) return;

                    void saveEdit(draft, options);
                },
            }
            : undefined;
        toasts.show(`Couldn't save your changes: ${failureReason(error)}.${where}`, "error", retry);

        return false;
    }

    try {
        deleteUnlessChanged(store, accountId, draft.id, version);
    } catch {
        toasts.show(notRemovedMessage, "error");
    }
    // The app's store is the current account's.
    if (accountId === session.currentId) app.store?.store.addStatus(status);
    toasts.show("Post edited.");

    return true;
};
