/**
 * The saved launch: what it holds, and reading it back before the first render.
 * @module
 */
import type { CredentialAccount, Instance, Status } from "../api/mod.ts";
import type { LaunchStore } from "./launch-store.ts";

/** What a launch shows before the server answers. */
export type LaunchRecord = {
    /** The app version that wrote it, as no other version reads it. */
    readonly version: string;
    readonly account: CredentialAccount;
    readonly instance: Instance;
    /** The newest home statuses, newest first. */
    readonly home: readonly Status[];
    /** The statuses that those reply to, as far as they were known. */
    readonly parents: readonly Status[];
};

/** The statuses a launch shows on home, and those they reply to. */
export type SavedHome = Pick<LaunchRecord, "home" | "parents">;

// Some browsers can hang on opening the database.
const PATIENCE = 500;

// A record that can't be deleted now is deleted by a later launch.
const discard = (store: LaunchStore): Promise<void> => store.delete().catch(() => undefined);

const read = async (
    store: LaunchStore,
    accountId: string,
    version: string,
): Promise<LaunchRecord | undefined> => {
    const saved = await store.get() as LaunchRecord | undefined;
    if (saved === undefined) return undefined;
    if (saved?.version === version && saved.account.id === accountId) return saved;

    void discard(store);

    return undefined;
};

/**
 * The record of the stored current account `accountId`, or `undefined` if none can be had in time.
 * A record of another account or version is deleted.
 */
export const readLaunch = async (
    store: LaunchStore,
    accountId: string | undefined,
    version: string,
): Promise<LaunchRecord | undefined> => {
    if (accountId === undefined) {
        void discard(store);

        return undefined;
    }

    // Without its record a launch is only slower, so the store's failures are ignored.
    const record = read(store, accountId, version).catch(() => undefined);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<undefined>((resolve) => {
        timer = setTimeout(() => resolve(undefined), PATIENCE);
    });

    try {
        return await Promise.race([record, late]);
    } finally {
        clearTimeout(timer);
    }
};

/** Gives the saved home statuses once: to the first account that runs, if they are its own. */
export const savedHomeOnce = (
    record: LaunchRecord | undefined,
): (accountId: string) => SavedHome | undefined => {
    let unshown = record;

    return (accountId) => {
        const saved = unshown;
        unshown = undefined;

        return saved?.account.id === accountId ? saved : undefined;
    };
};
