/**
 * The short messages shown over the page. Info ones go away by themselves, errors stay until dismissed.
 * @module
 */
import { createSubscriber } from "svelte/reactivity";

/** How long a message stays, in milliseconds. */
export const LIFETIME = 6000;
/** How many are shown at once. */
export const MAX = 3;

/** An error stays until dismissed, so no one misses it. */
export type ToastKind = "info" | "error";

export type Toast = { readonly id: number; readonly message: string; readonly kind: ToastKind };

/** The messages shown, newest last. Reading `items` updates what read it when they change. */
export class Toasts {
    #items: readonly Toast[] = [];
    #next = 0;
    readonly #timers = new Map<number, ReturnType<typeof setTimeout>>();
    /** How many ways, pointer and focus, the viewer is holding each one, so it stays. */
    readonly #held = new Map<number, number>();
    #update: (() => void) | undefined;
    readonly #track = createSubscriber((update) => {
        this.#update = update;

        return () => (this.#update = undefined);
    });

    get items(): readonly Toast[] {
        this.#track();

        return this.#items;
    }

    /**
     * Shows `message`, or restarts the time of the same message if it is already shown. Returns
     * the id to dismiss it with.
     */
    show(message: string, kind: ToastKind = "info"): number {
        const shown = this.#items.find((toast) => toast.message === message);
        if (shown !== undefined) {
            this.#start(shown.id);
            return shown.id;
        }

        const id = this.#next++;
        const items = [...this.#items, { id, message, kind }];
        for (const { id: dropped } of items.splice(0, Math.max(0, items.length - MAX))) {
            this.#forget(dropped);
        }

        this.#set(items);
        this.#start(id);

        return id;
    }

    /** Waits for `done` and shows `message` as an error if it rejects. True if it resolved. */
    async act(done: Promise<unknown> | undefined, message: string): Promise<boolean> {
        try {
            await done;
        } catch {
            this.show(message, "error");

            return false;
        }

        return true;
    }

    dismiss(id: number): void {
        this.#forget(id);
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

    #set(items: readonly Toast[]): void {
        this.#items = items;
        this.#update?.();
    }

    #start(id: number): void {
        this.#stop(id);
        if (this.#held.has(id) || this.#items.find((toast) => toast.id === id)?.kind === "error") {
            return;
        }

        this.#timers.set(id, setTimeout(() => this.dismiss(id), LIFETIME));
    }

    #stop(id: number): void {
        clearTimeout(this.#timers.get(id));
        this.#timers.delete(id);
    }

    #forget(id: number): void {
        this.#stop(id);
        this.#held.delete(id);
    }
}
