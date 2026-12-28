/**
 * What a post's ⋯ menu does about the post's author: loading the relationship and changing it.
 * @module
 */
import type { AccountMute, Client, Relationship } from "../../api/mod.ts";
import type { RelationshipActions } from "../../store/relationship-actions.ts";
import type { Store } from "../../store/store.ts";
import type { Task, Toasts } from "../../ui/toasts.ts";
import { stillRunning, undoable } from "./undo.ts";

/** What the menu can do about the author of a post. */
export type RelationshipChoice =
    | "follow"
    | "unfollow"
    | "mute"
    | "unmute"
    | "block"
    | "unblock";

/** What to tell the viewer once `choice` is made, going by the relationship before and after. */
export const relationshipDone = (
    choice: RelationshipChoice,
    handle: string,
    before: Pick<Relationship, "requested"> | undefined,
    after: Pick<Relationship, "requested"> | undefined,
): string => {
    switch (choice) {
        case "follow":
            return after?.requested ? `Follow request sent to ${handle}.` : `Following ${handle}.`;
        case "unfollow":
            return before?.requested ? "Follow request withdrawn." : `Unfollowed ${handle}.`;
        case "mute":
            return `Muted ${handle}.`;
        case "unmute":
            return `Unmuted ${handle}.`;
        case "block":
            return `Blocked ${handle}.`;
        case "unblock":
            return `Unblocked ${handle}.`;
    }
};

const OPPOSITES: Record<RelationshipChoice, RelationshipChoice> = {
    follow: "unfollow",
    unfollow: "follow",
    mute: "unmute",
    unmute: "mute",
    block: "unblock",
    unblock: "block",
};

/** Whether `relationship` is as `choice` leaves it. */
const isMade = (choice: RelationshipChoice, relationship: Relationship): boolean => {
    switch (choice) {
        case "follow":
            return relationship.following || relationship.requested;
        case "unfollow":
            return !relationship.following && !relationship.requested;
        case "mute":
            return relationship.muting;
        case "unmute":
            return !relationship.muting;
        case "block":
            return relationship.blocking;
        case "unblock":
            return !relationship.blocking;
    }
};

/** Whether the opposite of `choice` puts back everything it changed about `before`. */
const reversible = (
    choice: RelationshipChoice,
    before: Relationship,
    locked: boolean,
): boolean => {
    if (choice === "unfollow") {
        // A locked account has to approve a follow again, and a new follow has the default settings.
        const { following, showing_reblogs, notifying, languages, endorsed } = before;
        const plain = showing_reblogs && !notifying && !languages?.length && !endorsed;

        return following && !locked && plain;
    }
    // Unblocking doesn't bring back the follows and requests that a block ends.
    if (choice === "block") {
        const { blocking, following, followed_by, requested, requested_by } = before;

        return !(blocking || following || followed_by || requested || requested_by);
    }

    return !isMade(choice, before);
};

/** A mute for what is left of the one in `before`, or undefined once that has run out. */
const muteAgain = (before: Relationship): AccountMute | undefined => {
    const notifications = before.muting_notifications;
    if (before.muting_expires_at === null) return { notifications };

    const duration = Math.ceil((Date.parse(before.muting_expires_at) - Date.now()) / 1000);

    return duration > 0 ? { notifications, duration } : undefined;
};

type Account = { readonly id: string; readonly handle: string };

type Context = {
    readonly relationships: Pick<RelationshipActions, RelationshipChoice | "busy">;
    readonly store: Pick<Store, "relationship" | "account">;
    readonly toasts: Pick<Toasts, "act" | "show" | "sameAccount">;
    /** Asks which of the viewer's lists an account is in. */
    readonly listsOf: (id: string) => Promise<readonly unknown[]>;
};

/** Puts back what `choice` changed about `account`, whose relationship was `before`. */
const undo = (
    choice: RelationshipChoice,
    account: Account,
    context: Context,
    before: Relationship,
): void => {
    const { relationships, store, toasts } = context;
    const { id, handle } = account;
    const opposite = OPPOSITES[choice];
    const what = opposite === "unfollow" && store.relationship(id)?.requested
        ? `withdraw your request to follow ${handle}`
        : `${opposite} ${handle}`;

    const run = async (): Promise<void> => {
        // Before the check below, as a running call already shows what it hopes for.
        const kind = opposite === "mute" || opposite === "unmute" ? "mute" : "follow";
        if (relationships.busy(kind, id)) throw stillRunning();

        const now = store.relationship(id);
        if (now !== undefined && isMade(opposite, now)) return;
        // It would end what was done since: a follow after an unblock, or a block after an unfollow.
        if (opposite === "block" && now && !reversible("block", now, false)) return;
        if (opposite === "follow" && now?.blocking) return;

        const mute = opposite === "mute" ? muteAgain(before) : undefined;
        if (opposite === "mute" && mute === undefined) return;

        await changeRelationship(opposite, account, context, mute, true);
    };

    void toasts.act(run, { what, id });
};

/**
 * Makes `choice` about `account`, and tells the viewer once it has worked, with an Undo if that
 * puts everything back and this isn't `undoing`. It says nothing if a call that excludes it was
 * running, and rejects as `relationships` does.
 */
export const changeRelationship = async (
    choice: RelationshipChoice,
    account: Account,
    context: Context,
    mute?: AccountMute,
    undoing = false,
): Promise<void> => {
    const { relationships, store, toasts, listsOf } = context;
    const tell = undoable(toasts);
    const before = store.relationship(account.id);
    const locked = store.account(account.id)?.locked ?? false;
    let offered = !undoing && before !== undefined && reversible(choice, before, locked);
    // Unfollowing also takes the account out of the viewer's lists.
    if (offered && choice === "unfollow") {
        offered = await listsOf(account.id).then((lists) => lists.length === 0, () => false);
    }

    const called =
        await (choice === "mute"
            ? relationships.mute(account.id, mute)
            : relationships[choice](account.id));
    if (!called) return;

    const after = store.relationship(account.id);
    tell(
        relationshipDone(choice, account.handle, before, after),
        offered && before ? () => undo(choice, account, context, before) : undefined,
    );
};

/**
 * Gives a function that resolves once the store has the relationship with the account `id`,
 * fetching it if need be. It rejects if the fetch fails, and the next call fetches again.
 */
export const relationshipLoad = (
    id: string,
    store: Pick<Store, "relationship" | "addRelationships">,
    accounts: Pick<Client["accounts"], "relationships">,
): () => Promise<void> => {
    let loading: Promise<void> | undefined;

    return async () => {
        if (store.relationship(id) !== undefined) return;

        loading ??= accounts.relationships([id])
            .then((found) => store.addRelationships(found))
            .finally(() => loading = undefined);
        await loading;
    };
};

/** Mutes or blocks once `load` has the relationship, and offers a Retry if either of them fails. */
export const confirmChoice = (
    load: () => Promise<void>,
    choose: () => Promise<unknown>,
    task: Task,
    toasts: Pick<Toasts, "act">,
): Promise<boolean> => toasts.act(() => load().then(choose), task);
