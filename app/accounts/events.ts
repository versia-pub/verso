/**
 * Events about accounts for the rest of Verso: accounts created, received or moved, profiles
 * changed, and accounts deleted.
 * @module
 */

/** A local account was created. */
export type AccountCreated = {
    readonly type: "accounts.created";
    readonly accountId: string;
};

/**
 * A remote account was saved, new or changed. It has its own type, so that what reacts to local
 * users' profiles, such as sending them, never sees it.
 */
export type AccountReceived = {
    readonly type: "accounts.received";
    readonly accountId: string;
};

/** A local account's owner changed its profile. */
export type ProfileUpdated = {
    readonly type: "accounts.profile_updated";
    readonly accountId: string;
    /** Whether it was locked, and no longer is. */
    readonly unlocked: boolean;
};

/**
 * An account is about to be deleted, along with everything in other modules that cascades from it,
 * or emptied and kept as a deleted local account. It is emitted in the transaction that deletes its
 * rows, while they still exist, so modules can fix the counts those rows contributed to other
 * accounts and statuses.
 */
export type AccountDeleting = {
    readonly type: "accounts.deleting";
    readonly accountId: string;
};

/** An account, local or remote, moved to another account, local or remote. */
export type AccountMoved = {
    readonly type: "accounts.moved";
    readonly accountId: string;
    /** The account it moved to. */
    readonly movedToId: string;
};
