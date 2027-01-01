/**
 * What choosing an item of a post's ⋯ menu does, and what it tells the viewer.
 * @module
 */
import { ApiError, type Client, type Status } from "../../api/mod.ts";
import type { StatusActions } from "../../store/actions.ts";
import type { Store } from "../../store/store.ts";
import { actOnce } from "../../ui/act-once.ts";
import type { ComposerOpener } from "../../ui/app-context.ts";
import type { Toasts } from "../../ui/toasts.ts";
import { pinnedFeedName } from "../profile/sources.ts";
import { stillRunning, undoable } from "./undo.ts";

const COPIES = {
    link: { done: "Link copied.", task: "copy the link" },
    originalLink: { done: "Original link copied.", task: "copy the original link" },
    text: { done: "Text copied.", task: "copy the text" },
    response: { done: "API response copied.", task: "copy the API response" },
};

type CopyToasts = Pick<Toasts, "act" | "show">;

/** Tells the viewer once `copied` has worked. */
const tell = async (
    what: keyof typeof COPIES,
    copied: Promise<void>,
    toasts: CopyToasts,
): Promise<void> => {
    await copied;
    toasts.show(COPIES[what].done);
};

// Browsers leave the clipboard out of a page served over plain http.
const noClipboard = (): Promise<never> => Promise.reject(new Error("No clipboard"));

/** Copies `text`, and tells the viewer whether it did. */
export const copy = async (
    what: "link" | "originalLink" | "text",
    text: string,
    clipboard: Pick<Clipboard, "writeText"> | undefined,
    toasts: CopyToasts,
): Promise<void> => {
    const write = () => tell(what, clipboard?.writeText(text) ?? noClipboard(), toasts);

    await toasts.act(write, COPIES[what].task);
};

const writeLater = (
    text: Promise<string>,
    clipboard: Pick<Clipboard, "write" | "writeText">,
): Promise<void> => {
    if (globalThis.ClipboardItem === undefined) {
        return text.then((value) => clipboard.writeText(value));
    }

    const blob = text.then((value) => new Blob([value], { type: "text/plain" }));
    // A write that fails at once leaves it unread.
    blob.catch(() => {});

    // Safari only takes a write made while the click is handled, so the item waits for the text.
    return clipboard.write([new ClipboardItem({ "text/plain": blob })]);
};

/**
 * Fetches the status `id` with `get` and copies it as formatted JSON. Call it straight from the
 * click. It does nothing while it already runs for that status.
 */
export const copyResponse = async (
    id: string,
    get: (id: string) => Promise<unknown>,
    clipboard: Pick<Clipboard, "write" | "writeText"> | undefined,
    toasts: CopyToasts,
): Promise<void> => {
    const write = async (): Promise<void> => {
        // No await before this: Safari only takes a write while the click is handled.
        const copied = clipboard === undefined
            ? noClipboard()
            : writeLater(get(id).then((body) => JSON.stringify(body, null, 2)), clipboard);
        await tell("response", copied, toasts);
    };

    await actOnce(toasts, write, { what: COPIES.response.task, id });
};

/**
 * Opens the composer on the status `id`, which `accountId` posted, to edit it, unless one is
 * open by then or the account has switched. It does nothing while it already runs for it.
 */
export const openEdit = async (
    id: string,
    { client, accountId, currentId, store, composer, toasts }: {
        readonly client: Client;
        readonly accountId: string;
        readonly currentId: () => string | undefined;
        readonly store: Pick<Store, "removeStatus">;
        readonly composer: Pick<ComposerOpener, "open" | "isOpen">;
        readonly toasts: Pick<Toasts, "act" | "show">;
    },
): Promise<void> => {
    const open = async (): Promise<void> => {
        // Only a Retry can come with a composer open, and stays for when it has closed.
        if (composer.isOpen) throw new Error("A composer is open");

        // Imported on use, as it brings the editor with it.
        const { editTarget } = await import("../compose/composer-draft.ts");
        const target = await editTarget(client, id, accountId);
        if (target === undefined) {
            store.removeStatus(id);
            toasts.show("This post has been deleted.", "error");
        } else if (!composer.isOpen && currentId() === accountId) {
            composer.open(target);
        }
    };

    await actOnce(toasts, open, { what: "open the post to edit", id });
};

/**
 * Mutes or unmutes the conversation of the status `id`, and tells the viewer how it went, with an
 * Undo unless this is `undoing` one.
 */
export const setConversationMuted = async (
    id: string,
    mute: boolean,
    actions: Pick<StatusActions, "muteConversation">,
    store: Pick<Store, "status">,
    toasts: Pick<Toasts, "act" | "show" | "sameAccount">,
    undoing = false,
): Promise<void> => {
    const set = async (): Promise<void> => {
        const muted = store.status(id)?.muted;
        if (undoing && muted === mute) return;

        const tell = undoable(toasts);
        if (!await actions.muteConversation(id, mute)) {
            if (undoing) throw stillRunning();
            return;
        }

        const undo = (): void => void setConversationMuted(id, !mute, actions, store, toasts, true);
        tell(
            mute ? "Conversation muted." : "Conversation unmuted.",
            undoing || muted === mute ? undefined : undo,
        );
    };

    await actOnce(toasts, set, { what: `${mute ? "mute" : "unmute"} the conversation`, id });
};

/**
 * Pins the viewer's post to their profile or unpins it, shows that in the pinned posts if they
 * are loaded, and tells the viewer how it went, with an Undo unless this is `undoing` one.
 */
export const setPinned = async (
    post: Pick<Status, "id" | "account">,
    pin: boolean,
    actions: Pick<StatusActions, "pin">,
    store: Pick<Store, "existingFeed" | "status">,
    toasts: Pick<Toasts, "act" | "show" | "sameAccount">,
    undoing = false,
): Promise<void> => {
    const set = async (): Promise<void> => {
        const was = store.status(post.id)?.pinned;
        if (undoing && was === pin) return;

        const tell = undoable(toasts);
        try {
            if (!await actions.pin(post.id, pin)) {
                if (undoing) throw stillRunning();
                return;
            }
        } catch (thrown) {
            // The item is only on posts that can be pinned, so a 422 is the limit on pins.
            if (!pin || !(thrown instanceof ApiError) || thrown.status !== 422) throw thrown;

            toasts.show("You can’t pin any more posts. Unpin one first.", "error");
            return;
        }

        const pinned = store.existingFeed(pinnedFeedName(post.account.id));
        if (pinned?.loaded) {
            if (pin) pinned.prepend(post.id);
            else pinned.remove([post.id]);
        }
        // A load under way may answer from before the change, so a newer one takes its place.
        if (pinned?.loading) void pinned.loadNewest();

        const undo = (): void => void setPinned(post, !pin, actions, store, toasts, true);
        tell(
            pin ? "Pinned to your profile." : "Unpinned from your profile.",
            undoing || was === pin ? undefined : undo,
        );
    };

    await actOnce(toasts, set, { what: `${pin ? "pin" : "unpin"} the post`, id: post.id });
};

/**
 * Deletes the post `id` with `remove` and tells the viewer how it went. If it worked, calls `leave`
 * for the post the page is about, unless the viewer has left the page meanwhile. `false` from
 * `remove` is a repeated call, which says and does nothing, as the first one will.
 */
export const finishDelete = async (
    remove: () => Promise<boolean>,
    { id, toasts, focal, path, leave }: {
        readonly id: string;
        readonly toasts: Pick<Toasts, "act" | "show">;
        readonly focal: boolean;
        /** The path of the page the viewer is on. */
        readonly path: () => string;
        readonly leave: () => void;
    },
): Promise<void> => {
    // Read before a Retry, which can come from another page.
    const from = path();
    const run = async (): Promise<void> => {
        if (!await remove()) return;

        toasts.show("Post deleted.");
        if (focal && path() === from) leave();
    };

    await actOnce(toasts, run, { what: "delete the post", id });
};
