/**
 * Drafts kept on this device, per account.
 * @module
 */
import { z } from "zod";
import type { Visibility } from "../../api/mod.ts";
import type { KeyValueStore } from "../../session/context.ts";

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
        /** Drafts saved before focus points existed have none. */
        focus: z.object({ x: z.number(), y: z.number() }).nullable().default(null),
    })),
    poll: z.object({
        options: z.array(z.string()),
        expiresIn: z.number(),
        multiple: z.boolean(),
    }).nullable(),
    scheduledAt: z.string().nullable(),
});

/** A status being written. */
export type Draft = z.infer<typeof Draft>;

/** What a draft answers or quotes. */
export type DraftTarget = { readonly replyTo?: string; readonly quoteOf?: string };

/** The id of the draft kept for `target`, so writing to the same status again restores it. */
export const draftIdFor = ({ replyTo, quoteOf }: DraftTarget = {}): string => {
    if (replyTo !== undefined && quoteOf !== undefined) return `reply-${replyTo}-quote-${quoteOf}`;
    if (replyTo !== undefined) return `reply-${replyTo}`;
    if (quoteOf !== undefined) return `quote-${quoteOf}`;

    return "inline";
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
});

/** The stored drafts in their stored order, leaving out whatever isn't a draft. */
const read = (store: KeyValueStore, accountId: string): Draft[] => {
    const raw = store.getItem(keyFor(accountId));
    if (raw === null) return [];

    let parsed: unknown;
    try {
        parsed = JSON.parse(raw);
    } catch {
        return [];
    }
    if (!Array.isArray(parsed)) return [];

    return parsed.flatMap((entry) => {
        const draft = Draft.safeParse(entry);

        return draft.success ? [draft.data] : [];
    });
};

/** `drafts` without repeated ids, the latest saved first. */
const newestFirst = (drafts: Draft[]): Draft[] => {
    const seen = new Set<string>();

    return drafts
        .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0))
        .filter(({ id }) => !seen.has(id) && seen.add(id));
};

/** The account's drafts, the latest saved first. */
export const listDrafts = (store: KeyValueStore, accountId: string): Draft[] =>
    newestFirst(read(store, accountId));

/**
 * Saves `draft`, replacing the one with its id, and returns it as saved. Of the others, only the
 * latest are kept, so the draft is never the one dropped. Throws if the storage is full.
 */
export const saveDraft = (
    store: KeyValueStore,
    accountId: string,
    draft: Draft,
    now: () => Date = () => new Date(),
): Draft => {
    const saved = { ...draft, updatedAt: now().toISOString() };
    const others = newestFirst(read(store, accountId).filter(({ id }) => id !== draft.id));

    store.setItem(keyFor(accountId), JSON.stringify([saved, ...others].slice(0, maxDrafts)));

    return saved;
};

/** Deletes the draft `id`. Throws if the storage is full. */
export const deleteDraft = (store: KeyValueStore, accountId: string, id: string): void => {
    const drafts = read(store, accountId).filter((draft) => draft.id !== id);

    store.setItem(keyFor(accountId), JSON.stringify(drafts));
};

/**
 * `get()`, which is `localStorage` unless told otherwise. If the browser blocks access to it, a
 * store whose every call throws, so the failure shows where the store is used.
 */
export const deviceStore = (get: () => KeyValueStore = () => localStorage): KeyValueStore => {
    try {
        return get();
    } catch (error) {
        const fail = (): never => {
            throw error;
        };

        return { getItem: fail, setItem: fail, removeItem: fail };
    }
};
