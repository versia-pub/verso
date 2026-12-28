/**
 * What a post's ⋯ menu does about the post's author: loading the relationship and changing it.
 * @module
 */
import type { AccountMute, Client, Relationship } from "../../api/mod.ts";
import type { RelationshipActions } from "../../store/relationship-actions.ts";
import type { Store } from "../../store/store.ts";
import type { Task, Toasts } from "../../ui/toasts.ts";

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

/**
 * Makes `choice` about `account`, and tells the viewer once it has worked. It says nothing if a
 * call that excludes it was running, and rejects as `relationships` does.
 */
export const changeRelationship = async (
    choice: RelationshipChoice,
    account: { readonly id: string; readonly handle: string },
    { relationships, store, toasts }: {
        readonly relationships: Pick<RelationshipActions, RelationshipChoice>;
        readonly store: Pick<Store, "relationship">;
        readonly toasts: Pick<Toasts, "show">;
    },
    mute?: AccountMute,
): Promise<void> => {
    const before = store.relationship(account.id);
    const called =
        await (choice === "mute"
            ? relationships.mute(account.id, mute)
            : relationships[choice](account.id));
    if (!called) return;

    const after = store.relationship(account.id);
    toasts.show(relationshipDone(choice, account.handle, before, after));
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
