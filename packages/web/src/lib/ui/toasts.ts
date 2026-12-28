/**
 * The short messages shown over the page. Info ones go away by themselves, errors stay until dismissed.
 * @module
 */
import { createSubscriber } from "svelte/reactivity";
import { FailedTasks, type Task, type TaskToast } from "./failed-tasks.ts";

export type { Task } from "./failed-tasks.ts";

/** How long a message stays, in milliseconds. */
export const LIFETIME = 6000;
/** How long an info message with a button, like Undo, stays. */
export const ACTION_LIFETIME = 10_000;
/** How many are shown at once, unless more tasks than that have failed. */
export const MAX = 3;

/** An error stays until dismissed, so no one misses it. */
export type ToastKind = "info" | "error";

export type Toast = {
    readonly id: number;
    readonly message: string;
    readonly kind: ToastKind;
    readonly icon?: "offline";
    /** Its button, which `press` presses. */
    readonly action?: TaskToast["action"];
};

type Options = {
    /** The name of the server, for when it can't be reached. */
    readonly server?: () => string;
    /** Checks for the server again. True once it answers. */
    readonly reconnect?: () => Promise<boolean>;
    /** Reads `text` out to screen readers. */
    readonly announce?: (text: string) => void;
};

/** The messages shown, newest last. Reading `items` updates what read it when they change. */
export class Toasts {
    #items: readonly Toast[] = [];
    #next = 0;
    /** Moves on when the account changes. */
    #account = 0;
    readonly #timers = new Map<number, ReturnType<typeof setTimeout>>();
    /** How many ways, pointer and focus, the viewer is holding each one, so it stays. */
    readonly #held = new Map<number, number>();
    /** What the button of each one with a button does. */
    readonly #presses = new Map<number, () => void>();
    readonly #tasks: FailedTasks;
    #update: (() => void) | undefined;
    readonly #track = createSubscriber((update) => {
        this.#update = update;

        return () => (this.#update = undefined);
    });

    constructor({ server = () => location.host, reconnect, announce }: Options = {}) {
        this.#tasks = new FailedTasks(
            {
                show: (message) => this.show(message, "error"),
                change: (id, toast, press) => this.#change(id, toast, press),
                remove: (id) => this.dismiss(id),
                announce: (text) => announce?.(text),
            },
            server,
            reconnect,
        );
    }

    get items(): readonly Toast[] {
        this.#track();

        return this.#items;
    }

    /**
     * Shows `message`, or restarts the time of the same message if it is already shown. A button
     * labelled `action.label` dismisses it and runs `action.run`. An info message shown again
     * without one loses its button. Returns the id to dismiss it with.
     */
    show(
        message: string,
        kind: ToastKind = "info",
        action?: { readonly label: string; readonly run: () => void },
    ): number {
        // The toast of a failed task has a Retry of its own.
        const shown = this.#items.find((toast) =>
            toast.message === message && !this.#tasks.owns(toast.id)
        );
        const id = shown?.id ?? this.#append(message, kind);

        if (action !== undefined) {
            const { label, run } = action;
            this.#change(id, { action: { label, busy: false } }, () => {
                this.dismiss(id);
                run();
            });
        } else if (shown?.kind === "info" && shown.action) {
            // What it did may not be what this message is about.
            this.#change(id, { action: undefined }, () => {});
        }

        this.#start(id);

        return id;
    }

    /** Presses the button of the toast `id`. */
    press(id: number): void {
        this.#presses.get(id)?.();
    }

    /**
     * Calls `run` at once, and resolves to true if that resolves. If it rejects, an error toast
     * offers to run it again and it resolves to false, without waiting for a Retry. So what has
     * to follow success belongs inside `run`.
     */
    act(run: () => Promise<unknown> | undefined, task: string | Task): Promise<boolean> {
        return this.#tasks.act(run, task);
    }

    /** Shows that the server can't be reached. */
    unreached(): void {
        this.#tasks.unreached();
    }

    /** Takes that away again, unless its Retry is running. What failed meanwhile keeps a Retry. */
    reached(): void {
        this.#tasks.reached();
    }

    /** Drops the Retry of what ran through `act` and every Undo, for when the account has changed. */
    forgetTasks(): void {
        this.#account++;
        this.#tasks.forget();

        for (const { id, kind, action } of this.#items) {
            if (kind === "info" && action) this.dismiss(id);
        }
    }

    /** Gives a function that tells whether `forgetTasks` hasn't run since now. */
    sameAccount(): () => boolean {
        const account = this.#account;

        return () => account === this.#account;
    }

    dismiss(id: number): void {
        this.#forget(id);
        this.#tasks.dismissed(id);
        this.#set(this.#items.filter((toast) => toast.id !== id));
    }

    /** Stops the time of the message `id` running out, until each `hold` has a `release`. */
    hold(id: number): void {
        this.#held.set(id, (this.#held.get(id) ?? 0) + 1);
        this.#stop(id);
    }

    /** Ends a `hold`, and lets the time of the message run again, from the start, if none is left. */
    release(id: number): void {
        const left = (this.#held.get(id) ?? 0) - 1;
        if (left > 0) {
            this.#held.set(id, left);
            return;
        }

        this.#held.delete(id);
        if (this.#items.some((toast) => toast.id === id)) this.#start(id);
    }

    /** Adds a toast, dropping one if there are too many. Gives its id. */
    #append(message: string, kind: ToastKind): number {
        const id = this.#next++;
        const spare = this.#items.length < MAX ? undefined : this.#spare();
        if (spare !== undefined) {
            this.#forget(spare.id);
        }

        this.#set([...this.#items.filter((toast) => toast !== spare), { id, message, kind }]);

        return id;
    }

    /** The oldest message that isn't an error, or else the oldest that isn't of a failed task. */
    #spare(): Toast | undefined {
        return this.#items.find(({ kind }) => kind !== "error") ??
            this.#items.find(({ id }) => !this.#tasks.owns(id));
    }

    #change(id: number, fields: Partial<Toast>, press: () => void): void {
        this.#presses.set(id, press);
        this.#set(this.#items.map((toast) => toast.id === id ? { ...toast, ...fields } : toast));
    }

    #set(items: readonly Toast[]): void {
        this.#items = items;
        this.#update?.();
    }

    #start(id: number): void {
        this.#stop(id);
        const toast = this.#items.find((item) => item.id === id);
        if (this.#held.has(id) || toast?.kind === "error") return;

        const lifetime = toast?.action ? ACTION_LIFETIME : LIFETIME;
        this.#timers.set(id, setTimeout(() => this.dismiss(id), lifetime));
    }

    #stop(id: number): void {
        clearTimeout(this.#timers.get(id));
        this.#timers.delete(id);
    }

    #forget(id: number): void {
        this.#stop(id);
        this.#held.delete(id);
        this.#presses.delete(id);
    }
}
