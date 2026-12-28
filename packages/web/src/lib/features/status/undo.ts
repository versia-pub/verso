/**
 * The Undo offered by the toast of something done to a post or its author.
 * @module
 */
import type { Toasts } from "../../ui/toasts.ts";

/**
 * Call it before the change to be undone. Gives what tells the viewer the change was made, with an
 * Undo that calls `undo`, if there is one and the account is still the same.
 */
export const undoable = (
    toasts: Pick<Toasts, "show" | "sameAccount">,
): (message: string, undo?: () => void) => void => {
    const sameAccount = toasts.sameAccount();

    return (message, undo) => {
        const action = undo && sameAccount() ? { label: "Undo", run: undo } : undefined;
        toasts.show(message, "info", action);
    };
};

/** Fails an Undo whose call was ignored for another still running, so it doesn't look done. */
export const stillRunning = (): Error => new Error("A call that excludes this one is running");
