/**
 * A dialog about something one account chose, which the layout shows over the page.
 * @module
 */
import type { Session } from "../session/state.svelte.ts";

/** An open dialog. */
export type OpenDialog<T> = {
    /** Tells one opening from the next. */
    readonly id: number;
    readonly target: T;
};

/** Which dialog of one kind is open, if any. */
export class DialogHost<T> {
    #current = $state.raw<OpenDialog<T>>();
    #opened = 0;

    constructor(session: Pick<Session, "currentId">) {
        // It is one account's, so it closes when that account signs out or another takes over.
        $effect(() => {
            void session.currentId;
            this.#current = undefined;
        });
    }

    get current(): OpenDialog<T> | undefined {
        return this.#current;
    }

    open = (target: T): void => {
        this.#current = { id: ++this.#opened, target };
    };

    close = (): void => {
        this.#current = undefined;
    };
}
