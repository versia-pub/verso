/**
 * Drafts kept on this device, per account.
 * @module
 */
import { z } from "zod";
import type { Visibility } from "../../api/mod.ts";
import type { KeyValueStore } from "../../session/context.ts";
import { lenientArray, type Stored, stored } from "../../session/stored.ts";

/** The most drafts kept for an account. */
const maxDrafts = 50;

const Draft = z.object({
    id: z.string(),
    updatedAt: z.string(),
    text: z.string(),
    markdownMode: z.boolean(),
    spoiler: z.string(),
    sensitive: z.boolean(),
    visibility: z.enum(["public", "unlisted", "private", "direct"]) satisfies z.ZodType<Visibility>,
    language: z.string().nullable(),
    inReplyToId: z.string().nullable(),
    quotedStatusId: z.string().nullable(),
    media: z.array(z.object({
        id: z.string(),
        description: z.string(),
        previewUrl: z.string().nullable(),
        type: z.string(),
        /** The original file, to upload it again for another account. */
        url: z.string(),
        /** The account that uploaded it, the only one that may attach it. */
        accountId: z.string(),
        /** The size of the uploaded file in bytes. Media of a published status has none. */
        size: z.number().optional(),
        /** Drafts saved before focus points existed have none. */
        focus: z.object({ x: z.number(), y: z.number() }).nullable().default(null),
    })),
    poll: z.object({
        options: z.array(z.string()),
        expiresIn: z.number(),
        multiple: z.boolean(),
    }).nullable(),
    scheduledAt: z.string().nullable(),
    /** The published status it edits, and that status's `edited_at` when the edit began. */
    editing: z.object({ id: z.string(), base: z.string().nullable() }).nullable().default(null),
});

/** A status being written. */
export type Draft = z.infer<typeof Draft>;

/** What a draft answers, quotes or edits. */
export type DraftTarget = {
    readonly replyTo?: string;
    readonly quoteOf?: string;
    readonly edit?: string;
};

/** The id of the draft kept for `target`, so writing to the same status again restores it. */
export const draftIdFor = ({ replyTo, quoteOf, edit }: DraftTarget = {}): string => {
    if (edit !== undefined) return `edit-${edit}`;
    if (replyTo !== undefined && quoteOf !== undefined) return `reply-${replyTo}-quote-${quoteOf}`;
    if (replyTo !== undefined) return `reply-${replyTo}`;
    if (quoteOf !== undefined) return `quote-${quoteOf}`;

    return "new";
};

const keyFor = (accountId: string): string => `verso.drafts.${accountId}`;

/** A new draft with nothing in it. It has no `updatedAt` until it is saved. */
export const emptyDraft = (visibility: Visibility): Draft => ({
    id: crypto.randomUUID(),
    updatedAt: "",
    text: "",
    markdownMode: false,
    spoiler: "",
    sensitive: false,
    visibility,
    language: null,
    inReplyToId: null,
    quotedStatusId: null,
    media: [],
    poll: null,
    scheduledAt: null,
    editing: null,
});

/** The drafts stored for the account, in their stored order. Whatever isn't a draft is left out. */
const drafts = (store: KeyValueStore, accountId: string): Stored<Draft[]> =>
    stored(store, keyFor(accountId), lenientArray(Draft), []);

/** `list` without repeated ids, the latest saved first. */
const newestFirst = (list: readonly Draft[]): Draft[] => {
    const seen = new Set<string>();

    return [...list]
        .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))
        .filter(({ id }) => !seen.has(id) && seen.add(id));
};

/** The account's drafts, the latest saved first. */
export const listDrafts = (store: KeyValueStore, accountId: string): Draft[] =>
    newestFirst(drafts(store, accountId).get());

/** When the draft `id` was last saved, if it is stored and can be read. */
export const storedAt = (
    store: KeyValueStore,
    accountId: string,
    id: string,
): string | undefined => {
    try {
        return listDrafts(store, accountId).find((draft) => draft.id === id)?.updatedAt;
    } catch {
        return undefined;
    }
};

/**
 * Saves `draft`, replacing the one with the id `replaced`, or else its own, and returns it as saved.
 * Of the others, only the latest are kept, so the draft is never the one dropped. Throws if the
 * storage is full, which leaves the drafts as they were.
 */
export const saveDraft = (
    store: KeyValueStore,
    accountId: string,
    draft: Draft,
    now: () => Date = () => new Date(),
    replaced: string = draft.id,
): Draft => {
    const saved = { ...draft, updatedAt: now().toISOString() };
    const others = newestFirst(
        drafts(store, accountId).get().filter(({ id }) => id !== draft.id && id !== replaced),
    );

    drafts(store, accountId).set([saved, ...others].slice(0, maxDrafts));

    return saved;
};

/** Deletes the draft `id`. Throws if the storage is full. */
export const deleteDraft = (store: KeyValueStore, accountId: string, id: string): void => {
    const kept = drafts(store, accountId);

    kept.set(kept.get().filter((draft) => draft.id !== id));
};

/** Deletes the draft `id` like `deleteDraft`, unless another tab has saved it since `version`. */
export const deleteUnlessChanged = (
    store: KeyValueStore,
    accountId: string,
    id: string,
    version: string | undefined,
): void => {
    if (version !== undefined && storedAt(store, accountId, id) === version) {
        deleteDraft(store, accountId, id);
    }
};

/** What to say when a draft can't be saved. */
export const notKeptMessage = "Couldn't keep your draft on this device.";

/** What to say when a draft that was sent can't be deleted. */
export const notRemovedMessage = "Couldn't remove the sent draft from this device.";
