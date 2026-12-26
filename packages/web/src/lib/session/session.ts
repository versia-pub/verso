/**
 * Starting up with the stored accounts, and signing out of one.
 * @module
 */
import { ApiError, type CredentialAccount } from "../api/mod.ts";
import { wait } from "../timers.ts";
import { currentAccount, listAccounts, removeAccount } from "./accounts.ts";
import { clientFor, clientId, type SessionContext } from "./context.ts";

const attempts = 3;

/** The account's view, asked for up to three times, waiting 1 s then 2 s. A 401 isn't retried. */
const verify = async (context: SessionContext, token: string): Promise<CredentialAccount> => {
    for (let attempt = 1;; attempt++) {
        try {
            return await clientFor(context, token).accounts.verifyCredentials();
        } catch (error) {
            if (attempt === attempts || isRefused(error)) throw error;

            await (context.sleep ?? wait)(1000 * attempt);
        }
    }
};

const isRefused = (error: unknown): boolean => error instanceof ApiError && error.status === 401;

/**
 * The current account's own view, checked with the instance. An account whose token the instance
 * refuses is forgotten, `removed` is called, and the next one is tried. Any other failure is
 * retried, then thrown. Gives `undefined` when no account is left.
 */
export const restore = async (
    context: SessionContext,
    removed?: () => void,
): Promise<CredentialAccount | undefined> => {
    for (let stored = currentAccount(context); stored !== undefined;) {
        try {
            return await verify(context, stored.token);
        } catch (error) {
            if (!isRefused(error)) throw error;

            removeAccount(context, stored.id);
            removed?.();
            stored = currentAccount(context);
        }
    }

    return undefined;
};

/**
 * Forgets the account `id`, waits for `forgotten`, then revokes its token. If revoking fails the
 * account stays forgotten and the error is thrown.
 */
export const logout = async (
    context: SessionContext,
    id: string,
    forgotten?: () => Promise<void>,
): Promise<void> => {
    const stored = listAccounts(context).find((account) => account.id === id);
    if (stored === undefined) throw new Error(`There is no signed-in account ${id}`);

    removeAccount(context, id);
    await forgotten?.();

    await clientFor(context).oauth.revoke({ client_id: clientId }, stored.token);
};
