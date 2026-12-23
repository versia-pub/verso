/**
 * Hands a composer's draft to the outbox, which sends it whether or not the composer is still there.
 * @module
 */
import type { Account, Client } from "../../api/mod.ts";
import type { KeyValueStore } from "../../session/context.ts";
import type { ComposerTarget } from "./target.ts";
import type { App } from "../../ui/app-context.ts";
import { isEmpty } from "./autosave.ts";
import { deleteDraft, type Draft, listDrafts, saveDraft } from "./drafts.ts";
import type { Emoji } from "./emoji-catalog.ts";
import type { ComposeLimits } from "./limits.ts";
import { previewStatus } from "./preview.ts";
import { droppedMessage, sender } from "./send.ts";
import type { Submitted } from "./submit.ts";

/** What handing off a draft reads of the app. */
export type HandOffApp = Pick<App, "session" | "toasts"> & {
    readonly outbox: Pick<App["outbox"], "send" | "revise" | "holds">;
};

/** What a draft is handed off with. */
export type HandOffOptions = {
    readonly app: HandOffApp;
    /** Where the draft is kept until the server takes it. */
    readonly store: KeyValueStore;
    /** The account that posts it. */
    readonly accountId: string;
    /** That account's client. */
    readonly client: Client;
    readonly limits: ComposeLimits;
    /** The instance's custom emoji, for the preview. */
    readonly emojis: readonly Emoji[];
    /** What the draft answers or quotes. */
    readonly target: ComposerTarget;
};

/** The poster, for the preview. Only the current account's rows show, so another's name is enough. */
const posterOf = (session: App["session"], accountId: string): Account => {
    if (session.account?.id === accountId) return session.account;

    const acct = session.accounts.find(({ id }) => id === accountId)?.acct ?? "";
    const blank = "about:blank";

    return {
        id: accountId,
        username: acct,
        acct,
        url: blank,
        uri: blank,
        display_name: "",
        note: "",
        avatar: blank,
        avatar_static: blank,
        avatar_description: "",
        header: blank,
        header_static: blank,
        header_description: "",
        locked: false,
        fields: [],
        emojis: [],
        bot: false,
        group: false,
        discoverable: null,
        indexable: false,
        created_at: new Date(0).toISOString(),
        last_status_at: null,
        statuses_count: 0,
        followers_count: 0,
        following_count: 0,
        hide_collections: null,
        show_media: true,
        show_media_replies: true,
        show_featured: true,
        roles: null,
        feature_approval: { automatic: [], manual: [], current_user: "denied" },
        pronouns: {},
        birthday: null,
        location: null,
        timezone: null,
        avatar_overlays: [],
        avatar_mask: null,
        background: null,
        audio: null,
    };
};

/** When the draft `id` was last saved, if it is stored and can be read. */
const storedAt = (store: KeyValueStore, accountId: string, id: string): string | undefined => {
    try {
        return listDrafts(store, accountId).find((draft) => draft.id === id)?.updatedAt;
    } catch {
        return undefined;
    }
};

/** Saves `draft` under a new id and gives it to the outbox to post or schedule. */
export const handOff = (draft: Draft, options: HandOffOptions): void => {
    const { app, store, accountId, client, limits, emojis, target } = options;
    const { session, toasts, outbox } = app;
    // Its own id, so that writing another "new" post or reply can't overwrite it.
    const id = crypto.randomUUID();
    const queued = { ...draft, id };
    const account = posterOf(session, accountId);
    const createdAt = new Date().toISOString();
    let saved = false;

    const warn = (message = "Couldn't keep your draft on this device."): void =>
        void toasts.show(message, "error");
    /** What the outbox shows of `next`, and what opens it again. */
    const shown = (next: Draft) => ({
        status: previewStatus(next, { id, account, createdAt, emojis, target }),
        target: { ...target, draftId: id, accountId, draft: next },
    });

    try {
        saveDraft(store, accountId, queued, undefined, draft.id);
        saved = true;
    } catch {
        warn();
    }
    // What stays stored under the old id if the new one couldn't be.
    const left = saved ? undefined : storedAt(store, accountId, draft.id);

    const send = sender(queued, {
        client,
        accountId,
        limits,
        idempotencyKey: id,
        onRehosted: (rehosted, dropped) => {
            // The account may have signed out, which drops its posts.
            if (!outbox.holds(id)) return;

            try {
                saveDraft(store, accountId, rehosted);
                saved = true;
            } catch {
                warn();
            }
            if (dropped > 0) warn(droppedMessage(dropped));
            outbox.revise(id, shown(rehosted));
        },
    });

    const run = async (): Promise<Submitted> => {
        const result = await send();

        // Before the outbox lets go of it, so it never flashes in Drafts.
        try {
            if (saved) deleteDraft(store, accountId, id);
            if (left !== undefined && storedAt(store, accountId, draft.id) === left) {
                deleteDraft(store, accountId, draft.id);
            }
        } catch {
            warn("Couldn't remove the sent draft from this device.");
        }

        return result;
    };

    outbox.send(
        {
            id,
            accountId,
            ...shown(queued),
            scheduled: draft.scheduledAt !== null,
            // Drafts doesn't list one with no content, like a quote with no comment.
            saved: saved && !isEmpty(queued),
        },
        run,
    );
};
