/**
 * The messages as the UI reads them: reading `items` updates what read it when they change.
 * @module
 */
import { createSubscriber } from "svelte/reactivity";
import { type Toast, type ToastKind, Toasts } from "./toasts.ts";

/** A `Toasts` whose messages are reactive. */
export class ToastsState {
    readonly #toasts = new Toasts();
    readonly #track = createSubscriber((update) => this.#toasts.listen(update));

    get items(): readonly Toast[] {
        this.#track();

        return this.#toasts.items;
    }

    show(message: string, kind: ToastKind = "info"): number {
        return this.#toasts.show(message, kind);
    }

    act(done: Promise<unknown> | undefined, message: string): Promise<boolean> {
        return this.#toasts.act(done, message);
    }

    dismiss(id: number): void {
        this.#toasts.dismiss(id);
    }

    hold(id: number): void {
        this.#toasts.hold(id);
    }

    release(id: number): void {
        this.#toasts.release(id);
    }
}
