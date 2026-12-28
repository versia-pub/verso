/**
 * Says when the server can't be reached and when it is back, and checks the account and instance
 * again.
 * @module
 */
import { untrack } from "svelte";
import type { ConnectionState } from "../live/live.svelte.ts";
import type { Session } from "../session/state.svelte.ts";
import type { Toasts } from "../ui/toasts.ts";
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
    /** Told when the server can't be reached, and when it is back. */
    readonly toasts: Pick<Toasts, "unreached" | "reached">;
    /** Asks the server for something, and rejects if it can't. */
    readonly ping: () => Promise<unknown>;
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
    /** The latest `retry`. */
    #running: Promise<boolean> = Promise.resolve(true);
    // A field, as Svelte doesn't track a field's state that a constructor's own `$derived` reads.
    readonly #due = $derived(this.#missed && !this.#checking);

    constructor(options: ReconnectOptions) {
        this.#options = options;
        const open = $derived(options.live() === "open");
        let lost = false;

        // A running check says nothing yet, so it doesn't undo what an earlier one found.
        $effect(() => {
            if (this.#unreached === lost || (lost && this.#checking)) return;

            lost = !lost;
            untrack(() => lost ? options.toasts.unreached() : options.toasts.reached());
        });

        $effect(() => {
            if (!open) return;

            untrack(() => {
                if (!this.#unreached) options.toasts.reached();
                this.#reconnected();
            });
        });

        $effect(() => {
            if (this.#due) untrack(() => this.#reconnected());
        });

        $effect(() => {
            const events = options.events ?? globalThis;
            const online = (): void => {
                void this.#ping();
                this.#reconnected();
            };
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

    /** Whether something got no answer from the server. */
    get #unreached(): boolean {
        const { session, instance } = this.#options;

        return this.unreachable || session.unreached || instance.unreached;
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

    /**
     * Checks again what the server hasn't confirmed, or joins the `retry` that is running. Resolves
     * to false if the server didn't answer.
     */
    retry(): Promise<boolean> {
        if (!this.busy) this.#running = this.#retry();

        return this.#running;
    }

    async #retry(): Promise<boolean> {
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

        return !session.unreached && !instance.unreached;
    }

    /** `online` alone isn't proof, and no check runs when nothing has failed one. */
    async #ping(): Promise<void> {
        if (this.#checking || this.#unreached) return;

        try {
            await this.#options.ping();
        } catch {
            // Still out of reach, which the toast keeps saying.
            return;
        }

        this.#options.toasts.reached();
    }

    #reconnected(): void {
        this.#missed = this.#checking;
        if (!this.#missed && this.#failed) void this.retry();
    }
}
