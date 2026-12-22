/**
 * The session's logic, free of runes so it runs under tests: who is signed in, and what went wrong.
 * @module
 */
import type { CredentialAccount } from "../api/mod.ts";
import { isUnreached, messageOf } from "../errors.ts";
import { currentAccount, listAccounts, type StoredAccount, switchTo } from "./accounts.ts";
import type { SessionContext } from "./context.ts";
import { startLogin } from "./login.ts";
import { logout, restore } from "./session.ts";

/** What the UI reads of the session at one moment. */
export type SessionSnapshot = {
    /** The current account, as checked or as known at start. Kept when a later check fails. */
    readonly account: CredentialAccount | undefined;
    /** Whether the instance has checked `account` since the page opened. */
    readonly confirmed: boolean;
    /** Every stored account. */
    readonly accounts: readonly StoredAccount[];
    /** The id of the stored current account. */
    readonly currentId: string | undefined;
    /** Whether the first check is still going and no known account was given. */
    readonly loading: boolean;
    /** What the last action threw. */
    readonly error: string | undefined;
    /** Whether `error` is from a check that got no answer from the instance. */
    readonly unreached: boolean;
    /** Whether an action is running. */
    readonly pending: boolean;
};

/** Runs the session's actions on `context` and reports each change to `onChange`. */
export class SessionController {
    #snapshot: SessionSnapshot = {
        account: undefined,
        confirmed: false,
        accounts: [],
        currentId: undefined,
        loading: true,
        error: undefined,
        unreached: false,
        pending: false,
    };
    readonly #context: SessionContext;
    readonly #assign: (url: URL) => void;
    readonly #onChange: (snapshot: SessionSnapshot) => void;
    #started = false;
    #latest = 0;

    constructor(
        context: SessionContext,
        assign: (url: URL) => void,
        onChange: (snapshot: SessionSnapshot) => void,
    ) {
        this.#context = context;
        this.#assign = assign;
        this.#onChange = onChange;
    }

    /** The session as it is now. */
    get snapshot(): SessionSnapshot {
        return this.#snapshot;
    }

    /**
     * Checks the stored accounts. It does so once, however often it is called. `known` is shown
     * meanwhile if it is the stored current account.
     */
    start(known?: CredentialAccount): Promise<void> {
        if (this.#started) return Promise.resolve();
        this.#started = true;

        const stored = this.#stored();
        if (known !== undefined && known.id === stored.currentId) {
            this.#update({ ...stored, account: known, confirmed: false, loading: false });
        }

        return this.#act(() => {}, true);
    }

    /** Checks the current account again, as after a failure. */
    retry(): Promise<void> {
        return this.#act(() => {}, true);
    }

    /** Makes the stored account `id` current and checks only that one. */
    switchTo(id: string): Promise<void> {
        return this.#act(() => switchTo(this.#context, id), false);
    }

    /** Signs out of the account `id`, and checks the next one if that changes the current one. */
    logout(id: string): Promise<void> {
        // The account's connection closes before its token is revoked, or it reconnects and its
        // catch-up is refused. Effects that follow the session run before the next task.
        const forgotten = (): Promise<void> => {
            this.#update(this.#stored());

            return new Promise((resolve) => setTimeout(resolve));
        };

        return this.#act(() => logout(this.#context, id, forgotten), false);
    }

    /** Sends the user to log in, to come back to `returnTo`. */
    async login(returnTo: string): Promise<void> {
        this.#update({ error: undefined, unreached: false });

        try {
            this.#assign(await startLogin(this.#context, returnTo));
        } catch (thrown) {
            this.#update({ error: messageOf(thrown) });
        }
    }

    #update(changes: Partial<SessionSnapshot>): void {
        this.#snapshot = { ...this.#snapshot, ...changes };
        this.#onChange(this.#snapshot);
    }

    /** The stored accounts and current id, which are right whichever action ran last. */
    #stored(): Pick<SessionSnapshot, "accounts" | "currentId"> {
        return {
            accounts: listAccounts(this.#context),
            currentId: currentAccount(this.#context)?.id,
        };
    }

    /** Stops showing a refused account while the action `mine` checks the next one. */
    #forget(mine: number): void {
        const dropped = mine === this.#latest ? { account: undefined, confirmed: false } : {};

        this.#update({ ...this.#stored(), ...dropped });
    }

    /** Runs `action`, then checks the current account if `verify`, or if it isn't held and confirmed. */
    async #act(action: () => Promise<void> | void, verify: boolean): Promise<void> {
        const mine = ++this.#latest;
        let error: string | undefined;
        let unreached = false;
        this.#update({ error: undefined, unreached, pending: true });

        try {
            await action();
        } catch (thrown) {
            error = messageOf(thrown);
        }

        const stored = this.#stored();
        let { account, confirmed } = this.#snapshot;

        // An unconfirmed account's own check may be the older action whose result is dropped.
        if (verify || !confirmed || stored.currentId !== account?.id) {
            try {
                account = await restore(this.#context, () => this.#forget(mine));
                confirmed = account !== undefined;
            } catch (thrown) {
                // What the action threw comes first: a later check won't report it again.
                unreached = error === undefined && isUnreached(thrown);
                error ??= messageOf(thrown);
            }
        }

        // An older action can end after a newer one, so only the latest one's outcome is kept.
        if (mine !== this.#latest) {
            this.#update(this.#stored());

            return;
        }

        const now = this.#stored();
        const kept = account?.id === now.currentId ? account : undefined;

        this.#update({
            ...now,
            account: kept,
            confirmed: kept !== undefined && confirmed,
            error,
            unreached,
            loading: false,
            pending: false,
        });
    }
}
