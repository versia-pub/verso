/**
 * The session's logic, free of runes so it runs under tests: who is signed in, and what went wrong.
 * @module
 */
import type { CredentialAccount } from "../api/mod.ts";
import { messageOf } from "../errors.ts";
import { currentAccount, listAccounts, type StoredAccount, switchTo } from "./accounts.ts";
import type { SessionContext } from "./context.ts";
import { startLogin } from "./login.ts";
import { logout, restore } from "./session.ts";

/** What the UI reads of the session at one moment. */
export type SessionSnapshot = {
    /** The current account, once checked with the instance. Kept when a later check fails. */
    readonly account: CredentialAccount | undefined;
    /** Every stored account. */
    readonly accounts: readonly StoredAccount[];
    /** The id of the stored current account, which `account` follows once it is checked. */
    readonly currentId: string | undefined;
    /** Whether the first check is still going. */
    readonly loading: boolean;
    /** What the last action threw. */
    readonly error: string | undefined;
    /** Whether an action is running. */
    readonly pending: boolean;
};

/** Runs the session's actions on `context` and reports each change to `onChange`. */
export class SessionController {
    #snapshot: SessionSnapshot = {
        account: undefined,
        accounts: [],
        currentId: undefined,
        loading: true,
        error: undefined,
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

    /** Checks the stored accounts. It does so once, however often it is called. */
    start(): Promise<void> {
        if (this.#started) return Promise.resolve();
        this.#started = true;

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

    /** Signs out of the account `id`. Only a change of current account needs the next one checked. */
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
        this.#update({ error: undefined });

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

    /** Runs `action`, then checks the current account if `verify` or if it isn't the one held. */
    async #act(action: () => Promise<void> | void, verify: boolean): Promise<void> {
        const mine = ++this.#latest;
        let error: string | undefined;
        this.#update({ error: undefined, pending: true });

        try {
            await action();
        } catch (thrown) {
            error = messageOf(thrown);
        }

        const stored = this.#stored();
        let account = this.#snapshot.account;

        if (verify || stored.currentId !== account?.id) {
            try {
                account = await restore(this.#context);
            } catch (thrown) {
                error = messageOf(thrown);
            }
        }

        // An older action can end after a newer one, so only the latest one's outcome is kept.
        if (mine !== this.#latest) {
            this.#update(this.#stored());

            return;
        }

        const now = this.#stored();
        const kept = account?.id === now.currentId ? account : undefined;

        this.#update({ ...now, account: kept, error, loading: false, pending: false });
    }
}
