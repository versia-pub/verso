/**
 * Deletes a post and opens a new draft of it, losing no text or media if a call fails.
 * @module
 */
import { ApiError, type Client } from "../../api/mod.ts";
import { ifFound } from "../../errors.ts";
import type { KeyValueStore } from "../../session/context.ts";
import type { StatusActions } from "../../store/actions.ts";
import type { Store } from "../../store/store.ts";
import { actOnce } from "../../ui/act-once.ts";
import type { ComposerOpener } from "../../ui/app-context.ts";
import type { Toasts } from "../../ui/toasts.ts";
import { deleteDraft, type Draft, saveDraft } from "./drafts.ts";
import type { ComposeLimits } from "./limits.ts";
import type { ComposerTarget } from "./target.ts";

/** What redrafting a post needs. */
export type Redrafting = {
    readonly client: Client;
    /** The account that posted it, which the draft is kept under. */
    readonly accountId: string;
    readonly currentId: () => string | undefined;
    readonly limits: ComposeLimits;
    readonly device: KeyValueStore;
    readonly actions: Pick<StatusActions, "delete">;
    readonly store: Pick<Store, "removeStatus">;
    readonly composer: Pick<ComposerOpener, "open" | "isOpen">;
    readonly toasts: Pick<Toasts, "act" | "show">;
    /** Whether it is the post the page is about. */
    readonly focal: boolean;
    /** The path of the page the viewer is on. */
    readonly path: () => string;
    /** Leaves the post's page, and resolves once the page behind it is shown. */
    readonly leave: () => Promise<void>;
};

type Prepared = { readonly draft: Draft; readonly target: ComposerTarget };

/** A new draft of the status `id`, and what opens it. Nothing if the status is gone. */
const prepare = async (
    id: string,
    { client, accountId, limits }: Redrafting,
): Promise<Prepared | undefined> => {
    const status = await ifFound(client.statuses.get(id));
    if (status === undefined) return undefined;

    // Imported on use, as they bring the editor with them.
    const [{ redraft }, { draftTarget }] = await Promise.all([
        import("./post-draft.ts"),
        import("./composer-draft.ts"),
    ]);
    const draft = redraft(status, await client.statuses.source(id), accountId, limits);

    return { draft, target: await draftTarget(client, draft, accountId) };
};

/** Whether the device stored `draft`. */
const keep = ({ device, accountId }: Redrafting, draft: Draft): boolean => {
    try {
        saveDraft(device, accountId, draft);
    } catch {
        return false;
    }

    return true;
};

const discard = ({ device, accountId }: Redrafting, draft: Draft): void => {
    try {
        deleteDraft(device, accountId, draft.id);
    } catch {
        // A copy of a post that is still there then stays in Drafts, which loses nothing.
    }
};

/** Redrafts the status `id` for a viewer who asked on the page `from`. */
const run = async (id: string, context: Redrafting, from: string): Promise<void> => {
    const { actions, composer, toasts, focal, path } = context;

    const prepared = await prepare(id, context);
    if (prepared === undefined) {
        context.store.removeStatus(id);
        toasts.show("This post has been deleted.", "error");
        return;
    }

    const { draft, target } = prepared;
    // Before deleting, so the text outlives whatever happens next.
    const stored = keep(context, draft);
    const open = (): void => composer.open(stored ? target : { ...target, draft });

    try {
        // The other delete says how it went. The draft stays, in case that one takes the media.
        if (!await actions.delete(id, { keepMedia: true })) return;
    } catch (error) {
        // A 5xx may come from a proxy that gave up waiting, after the server deleted it.
        if (error instanceof ApiError && error.status < 500) {
            if (stored) discard(context, draft);
            toasts.show("Couldn’t delete the post.", "error", {
                label: "Retry",
                run: () => {
                    // It would delete as an account the viewer has left.
                    if (context.currentId() === context.accountId) void attempt(id, context, from);
                },
            });
            return;
        }

        const unsure = "Couldn’t confirm that the post was deleted.";
        toasts.show(stored ? `${unsure} The draft is in Drafts.` : unsure, "error");
        if (!stored) open();
        return;
    }

    if (focal && path() === from) await context.leave();

    // A draft the device couldn't store would be lost if it weren't opened.
    if (!stored) open();
    else if (context.currentId() !== context.accountId) return;
    else if (composer.isOpen) toasts.show("Post deleted. The draft is in Drafts.");
    else open();
};

const attempt = (id: string, context: Redrafting, from: string): Promise<void> =>
    actOnce(context.toasts, () => run(id, context, from), { what: "redraft the post", id });

/** Deletes the status `id` and opens a draft of it. Does nothing while it already runs for it. */
export const deleteAndRedraft = (id: string, context: Redrafting): Promise<void> =>
    attempt(id, context, context.path());
