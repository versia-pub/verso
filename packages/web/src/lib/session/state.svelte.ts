/**
 * The session as the UI reads it: who is signed in, who else could be, and what went wrong.
 * @module
 */
import type { CredentialAccount } from "../api/mod.ts";
import { currentAccount, type StoredAccount } from "./accounts.ts";
import type { SessionContext } from "./context.ts";
import { SessionController, type SessionSnapshot } from "./controller.ts";

/** The session of the signed-in accounts, kept in step with what is stored. */
export class Session {
    /** The current account, as checked or as known at start. Kept when a later check fails. */
    account = $state.raw<CredentialAccount>();
    /** Whether the instance has checked `account` since the page opened. */
    confirmed = $state(false);
    /** Every stored account. */
    accounts = $state.raw<readonly StoredAccount[]>([]);
    /** The id of the stored current account. */
    currentId = $state<string>();
    /** Whether the first check is still going and no known account was given. */
    loading = $state(true);
    /** What the last action threw. */
    error = $state<string>();
    /** Whether `error` is from a check that got no answer from the instance. */
    unreached = $state(false);
    /** Whether an action is running. */
    pending = $state(false);

    readonly #controller: SessionController;
    readonly #storedAtStart: boolean;

    constructor(context: SessionContext, assign: (url: URL) => void) {
        this.#storedAtStart = currentAccount(context) !== undefined;
        this.#controller = new SessionController(context, assign, (snapshot) => {
            this.#mirror(snapshot);
        });
    }

    /** Whether an account is stored, even if its details haven't been checked. */
    get signedIn(): boolean {
        return this.currentId !== undefined;
    }

    /** Whether the viewer is signed in, or will be if the first check accepts their stored account. */
    get expectsSignedIn(): boolean {
        return this.loading ? this.#storedAtStart : this.signedIn;
    }

    /** The stored current account. */
    get current(): StoredAccount | undefined {
        return this.accounts.find(({ id }) => id === this.currentId);
    }

    /** Checks the stored accounts. It does so once, however often it is called. */
    start(known?: CredentialAccount): Promise<void> {
        return this.#controller.start(known);
    }

    /** Checks the current account again, as after a failure. */
    retry(): Promise<void> {
        return this.#controller.retry();
    }

    /** Makes the stored account `id` current and checks only that one. */
    switchTo(id: string): Promise<void> {
        return this.#controller.switchTo(id);
    }

    /** Signs out of the account `id`. Only a change of current account needs the next one checked. */
    logout(id: string): Promise<void> {
        return this.#controller.logout(id);
    }

    /** Sends the user to log in, to come back to the page they are on. */
    login(): Promise<void> {
        return this.#controller.login(location.pathname + location.search);
    }

    #mirror(snapshot: SessionSnapshot): void {
        this.account = snapshot.account;
        this.confirmed = snapshot.confirmed;
        this.accounts = snapshot.accounts;
        this.currentId = snapshot.currentId;
        this.loading = snapshot.loading;
        this.error = snapshot.error;
        this.unreached = snapshot.unreached;
        this.pending = snapshot.pending;
    }
}

/** A session on `context`. `assign` goes to a page, and defaults to `location.assign`. */
export const createSession = (
    context: SessionContext,
    assign: (url: URL) => void = (url) => location.assign(url.href),
): Session => new Session(context, assign);
