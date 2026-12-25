/**
 * Checks the account and instance again when the server couldn't be reached.
 * @module
 */
import { untrack } from "svelte";
import type { ConnectionState } from "../live/live.svelte.ts";
import type { Session } from "../session/state.svelte.ts";
import type { InstanceState } from "./instance.svelte.ts";

/** What `Reconnect` works with. */
export type ReconnectOptions = {
    readonly session: Pick<
        Session,
        "account" | "confirmed" | "signedIn" | "pending" | "error" | "unreached" | "retry"
    >;
    readonly instance: Pick<
        InstanceState,
        "confirmed" | "error" | "unreached" | "loading" | "load"
    >;
    /** The state of the account's live connection, if it has one. */
    readonly live: () => ConnectionState | undefined;
    /** Makes a live connection that is waiting to reconnect do it now. */
    readonly wake: () => void;
    /** Where `online` events arrive, the window by default. */
    readonly events?: EventTarget;
};

/**
 * Retries failed checks when asked to, or when the connection comes back. Create it while a
 * component initialises: it keeps effects.
 */
export class Reconnect {
    /** Whether `retry` is running. */
    busy = $state(false);

    readonly #options: ReconnectOptions;
    /** Whether the connection came back during a check, which may have failed before that. */
    #missed = $state(false);
    /** Whether the server was `unreachable` when the running `retry` started. */
    #wasUnreachable = false;
    // A field, as Svelte doesn't track a field's state that a constructor's own `$derived` reads.
    readonly #due = $derived(this.#missed && !this.#checking);

    constructor(options: ReconnectOptions) {
        this.#options = options;
        const open = $derived(options.live() === "open");

        $effect(() => {
            if (open) untrack(() => this.#reconnected());
        });

        $effect(() => {
            if (this.#due) untrack(() => this.#reconnected());
        });

        $effect(() => {
            const events = options.events ?? globalThis;
            const online = (): void => this.#reconnected();
            events.addEventListener("online", online);

            return () => events.removeEventListener("online", online);
        });
    }

    /**
     * Whether the account shown was saved, and the server couldn't be reached to check it. It stays
     * so until a `retry` ends, which may confirm the account before the instance.
     */
    get unreachable(): boolean {
        const { session, instance } = this.#options;
        if (session.account === undefined) return false;
        // An error with another cause has to be seen.
        if (session.error !== undefined && !session.unreached) return false;
        if (this.busy && this.#wasUnreachable) return true;

        return !session.confirmed && (session.unreached || instance.unreached);
    }

    get #failed(): boolean {
        const { session, instance } = this.#options;

        return (session.signedIn && !session.confirmed && session.error !== undefined) ||
            (!instance.confirmed && instance.error !== undefined);
    }

    get #checking(): boolean {
        const { session, instance } = this.#options;

        return this.busy || session.pending || instance.loading;
    }

    /** Checks again what the server hasn't confirmed. A call while one runs does nothing. */
    async retry(): Promise<void> {
        if (this.busy) return;
        const { session, instance } = this.#options;

        this.#wasUnreachable = this.unreachable;
        this.busy = true;
        await Promise.all([
            session.signedIn && !session.confirmed ? session.retry() : undefined,
            instance.confirmed ? undefined : instance.load(),
        ]);
        this.busy = false;

        // Home catches up when the connection opens, which its backoff can put off.
        if (!this.#failed) this.#options.wake();
    }

    #reconnected(): void {
        this.#missed = this.#checking;
        if (!this.#missed && this.#failed) void this.retry();
    }
}
