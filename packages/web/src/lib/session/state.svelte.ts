/**
 * The session as the UI reads it: who is signed in, who else could be, and what went wrong.
 * @module
 */
import type { CredentialAccount } from "../api/mod.ts";
import { isUnreached, messageOf } from "../errors.ts";
import { wait } from "../timers.ts";
import { currentAccount, listAccounts, type StoredAccount, switchTo } from "./accounts.ts";
import type { SessionContext } from "./context.ts";
import { startLogin } from "./login.ts";
import { logout, restore } from "./session.ts";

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

    readonly #context: SessionContext;
    readonly #assign: (url: URL) => void;
    readonly #storedAtStart: StoredAccount | undefined;
    #started = false;
    #latest = 0;

    constructor(context: SessionContext, assign: (url: URL) => void) {
        this.#context = context;
        this.#assign = assign;
        this.#storedAtStart = currentAccount(context);
    }

    /** Whether an account is stored, even if its details haven't been checked. */
    get signedIn(): boolean {
        return this.currentId !== undefined;
    }

    /** Whether the viewer is signed in, or will be if the first check accepts their stored account. */
    get expectsSignedIn(): boolean {
        return this.loading ? this.#storedAtStart !== undefined : this.signedIn;
    }

    /** The stored current account, which the first check may not have accepted yet. */
    get expected(): StoredAccount | undefined {
        return this.loading ? this.#storedAtStart : this.current;
    }

    /** The stored current account. */
    get current(): StoredAccount | undefined {
        return this.accounts.find(({ id }) => id === this.currentId);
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
            this.#assignStored(stored);
            this.account = known;
            this.confirmed = false;
            this.loading = false;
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
            this.#assignStored();

            return wait(0);
        };

        return this.#act(() => logout(this.#context, id, forgotten), false);
    }

    /** Sends the user to log in, to come back to `returnTo`, by default the page they are on. */
    async login(returnTo = location.pathname + location.search): Promise<void> {
        this.error = undefined;
        this.unreached = false;

        try {
            this.#assign(await startLogin(this.#context, returnTo));
        } catch (thrown) {
            this.error = messageOf(thrown);
        }
    }

    /** The stored accounts and current id, which are right whichever action ran last. */
    #stored(): Pick<Session, "accounts" | "currentId"> {
        return {
            accounts: listAccounts(this.#context),
            currentId: currentAccount(this.#context)?.id,
        };
    }

    #assignStored({ accounts, currentId } = this.#stored()): void {
        this.accounts = accounts;
        this.currentId = currentId;
    }

    /** Stops showing a refused account while the action `mine` checks the next one. */
    #forget(mine: number): void {
        if (mine === this.#latest) {
            this.account = undefined;
            this.confirmed = false;
        }

        this.#assignStored();
    }

    /** Runs `action`, then checks the current account if `verify`, or if it isn't held and confirmed. */
    async #act(action: () => Promise<void> | void, verify: boolean): Promise<void> {
        const mine = ++this.#latest;
        let error: string | undefined;
        let unreached = false;
        this.error = undefined;
        this.unreached = unreached;
        this.pending = true;

        try {
            await action();
        } catch (thrown) {
            error = messageOf(thrown);
        }

        const stored = this.#stored();
        let { account, confirmed } = this;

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
            this.#assignStored();

            return;
        }

        const now = this.#stored();
        const kept = account?.id === now.currentId ? account : undefined;

        this.#assignStored(now);
        this.account = kept;
        this.confirmed = kept !== undefined && confirmed;
        this.error = error;
        this.unreached = unreached;
        this.loading = false;
        this.pending = false;
    }
}

/** A session on `context`. `assign` goes to a page, and defaults to `location.assign`. */
export const createSession = (
    context: SessionContext,
    assign: (url: URL) => void = (url) => location.assign(url.href),
): Session => new Session(context, assign);
