/**
 * Starting up with the stored accounts, and signing out of one.
 * @module
 */
import { ApiError, type CredentialAccount } from "../api/mod.ts";
import { currentAccount, listAccounts, removeAccount } from "./accounts.ts";
import { clientFor, clientId, type SessionContext } from "./context.ts";

/**
 * The current account's own view, checked with the instance. An account whose token the instance
 * refuses is forgotten, and the next one is tried. Gives `undefined` when none is left.
 */
export const restore = async (context: SessionContext): Promise<CredentialAccount | undefined> => {
    for (let stored = currentAccount(context); stored !== undefined;) {
        try {
            return await clientFor(context, stored.token).accounts.verifyCredentials();
        } catch (error) {
            if (!(error instanceof ApiError && error.status === 401)) throw error;

            removeAccount(context, stored.id);
            stored = currentAccount(context);
        }
    }

    return undefined;
};

/**
 * Forgets the account `id`, then revokes its token. If revoking fails the account stays forgotten
 * and the error is thrown.
 */
export const logout = async (context: SessionContext, id: string): Promise<void> => {
    const stored = listAccounts(context).find((account) => account.id === id);
    if (stored === undefined) throw new Error(`There is no signed-in account ${id}`);

    removeAccount(context, id);

    await clientFor(context).oauth.revoke({ client_id: clientId }, stored.token);
};
