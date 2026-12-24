/**
 * Where a composer's draft starts, and how it changes hands.
 * @module
 */
import { ApiError, type Client, type Status, type Visibility } from "../../api/mod.ts";
import type { KeyValueStore } from "../../session/context.ts";
import type { ComposerTarget } from "./target.ts";
import { isEmpty } from "./autosave.ts";
import {
    deleteDraft,
    type Draft,
    draftIdFor,
    emptyDraft,
    listDrafts,
    saveDraft,
} from "./drafts.ts";
import { sameContent, saveAnswered } from "./edit.ts";
import { editDraft } from "./post-draft.ts";
import { morePrivate, replyPrefill } from "./reply.ts";
import { quotedStatus } from "../../ui/status/quote.ts";
import { quoteNotice } from "../../ui/status/thread.ts";

/** The draft a composer starts with. */
export type Loaded = {
    readonly draft: Draft;
    /** Whether the saved drafts couldn't be read. */
    readonly failed: boolean;
};

/** The draft saved for `target`, or a new one with what a reply to it starts with. */
export const loadDraft = (
    store: KeyValueStore,
    accountId: string,
    target: ComposerTarget,
    preferred: Visibility,
): Loaded => {
    const { edit, replyTo, quoteOf } = target;
    const id = edit?.original.id ?? draftIdFor({
        ...(replyTo && { replyTo: replyTo.id }),
        ...(quoteOf && { quoteOf: quoteOf.id }),
    });
    let drafts: Draft[] = [];
    let failed = false;

    try {
        drafts = listDrafts(store, accountId);
    } catch {
        failed = true;
    }

    if (edit !== undefined) {
        const kept = drafts.find((draft) => draft.id === id);
        const changed = kept !== undefined && !sameContent(kept, edit.original);

        return { draft: changed ? kept : edit.original, failed };
    }

    const saved = drafts.find((draft) => draft.id === target.draftId) ?? target.draft ??
        drafts.find((draft) => draft.id === id);
    if (saved !== undefined) {
        // An edit whose status is gone can still be posted as a new one.
        return { draft: saved.editing === null ? saved : { ...saved, editing: null }, failed };
    }

    const prefill = replyPrefill(replyTo, accountId, preferred);

    // The server makes a quote no wider than what it quotes.
    const visibility = quoteOf === undefined
        ? prefill.visibility
        : morePrivate(prefill.visibility, quoteOf.visibility);

    return {
        draft: {
            ...emptyDraft(visibility),
            id,
            text: `${prefill.text}${target.text ?? ""}`,
            inReplyToId: replyTo?.id ?? null,
            quotedStatusId: quoteOf?.id ?? null,
        },
        failed,
    };
};

/** Whether moving `draft` to the account `to` would replace a draft of the same id with content. */
export const draftClash = (store: KeyValueStore, to: string, draft: Draft): boolean =>
    !isEmpty(draft) &&
    listDrafts(store, to).some((other) => other.id === draft.id && !isEmpty(other));

/**
 * Saves `draft` under the account `to` and then deletes it from the account `from`, so a failure
 * leaves it with `from`. It replaces a draft of the same id under `to`, unless `keepBoth` saves it
 * under a new id. Nothing is saved if it is empty. Returns what was saved, and throws if the
 * storage is full.
 */
export const moveDraft = (
    store: KeyValueStore,
    from: string,
    to: string,
    draft: Draft,
    { keepBoth = false, now }: { keepBoth?: boolean; now?: () => Date } = {},
): Draft | undefined => {
    const moved = keepBoth ? { ...draft, id: crypto.randomUUID() } : draft;
    const empty = isEmpty(draft);

    if (!empty) saveDraft(store, to, moved, now);
    deleteDraft(store, from, draft.id);

    return empty ? undefined : moved;
};

/** The status `statusId`, or nothing if it is gone. */
const fetchStatus = async (
    client: Client,
    statusId: string | null,
): Promise<Status | undefined> => {
    if (statusId === null) return undefined;

    try {
        return await client.statuses.get(statusId);
    } catch (error) {
        if (error instanceof ApiError && error.status === 404) return undefined;

        throw error;
    }
};

/** What opens the status `id`, which `accountId` posted, to edit it. Nothing if it is gone. */
export const editTarget = async (
    client: Client,
    id: string,
    accountId: string,
): Promise<ComposerTarget | undefined> => {
    // Or it would open on what the post says before the save.
    await saveAnswered(id);
    const status = await fetchStatus(client, id);
    if (status === undefined) return undefined;

    const [source, replyTo] = await Promise.all([
        client.statuses.source(id),
        fetchStatus(client, status.in_reply_to_id),
    ]);
    // A quote of someone the viewer blocks or mutes comes with their status, which feeds hide.
    const quoteOf = quoteNotice(status.quote) === null ? quotedStatus(status.quote) : null;

    return {
        accountId,
        edit: { status, original: editDraft(status, source, accountId) },
        ...(replyTo && { replyTo }),
        ...(quoteOf && { quoteOf }),
    };
};

/** What opens `draft`, kept under `accountId`: the statuses it answers and quotes, unless gone. */
export const draftTarget = async (
    client: Client | undefined,
    draft: Draft,
    accountId: string,
): Promise<ComposerTarget> => {
    const target = { draftId: draft.id, accountId };
    const { editing, inReplyToId, quotedStatusId } = draft;
    if (editing === null && inReplyToId === null && quotedStatusId === null) return target;

    if (client === undefined) throw new Error("No client to fetch the draft's statuses with.");

    const edit = editing && await editTarget(client, editing.id, accountId);
    if (edit) return edit;

    const [replyTo, quoteOf] = await Promise.all([
        fetchStatus(client, draft.inReplyToId),
        fetchStatus(client, draft.quotedStatusId),
    ]);

    return { ...target, ...(replyTo && { replyTo }), ...(quoteOf && { quoteOf }) };
};
