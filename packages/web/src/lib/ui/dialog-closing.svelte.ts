/**
 * Closing a dialog that is removed once it has closed, so it fades out and focus isn't lost.
 * @module
 */
import { transitionsEnded } from "./motion.ts";

/** How to close the dialog, and to tell its component whether it still can show anything. */
export type DialogClosing = {
    close(): void;
    /** For the dialog's `close` event. Calls `onClose` once it has faded out. */
    closed(): Promise<void>;
    /** Whether its component is gone while the page stays open. */
    readonly gone: boolean;
};

/** Looks after closing the `dialog` of a component. Call it while the component initialises. */
export const dialogClosing = (
    dialog: () => HTMLDialogElement | undefined,
    onClose: () => void,
): DialogClosing => {
    // The browser gives focus back on close, but not to a row that is gone or from a removed dialog.
    const rescueFocus = (): void => {
        const active = document.activeElement;
        if (active === null || active === document.body || dialog()?.contains(active)) {
            document.getElementById("main")?.focus({ preventScroll: true });
        }
    };

    // An account switch can remove the dialog, and a removed dialog still says it's open.
    let gone = false;
    $effect(() => () => {
        gone = true;
        // Moving focus blurs, which may set state, and a teardown may not.
        queueMicrotask(rescueFocus);
    });

    return {
        close: () => {
            if (!gone) dialog()?.close();
        },
        closed: async () => {
            const node = dialog();
            // Svelte sets the binding of a removed dialog to null, and its event may still come.
            if (!node) return;

            rescueFocus();
            node.inert = true;
            await transitionsEnded(node);
            if (!gone) onClose();
        },
        get gone() {
            return gone;
        },
    };
};
