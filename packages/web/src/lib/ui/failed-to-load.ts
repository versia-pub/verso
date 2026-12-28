/**
 * What the viewer is told when code that loads on use doesn't.
 * @module
 */
import type { Toasts } from "./toasts.ts";

type Failed = {
    /** What the toast says, without its full stop. */
    readonly failure: string;
    readonly load: () => Promise<unknown>;
    readonly toasts: Pick<Toasts, "show">;
    /** What had focus when the code was asked for. */
    readonly opener: Element | null;
    /** Asks for it again, once a Retry has loaded the code. */
    readonly again?: () => void;
};

/** Says that code didn't load, with a Retry that loads it, and asks `again` if `opener` is there. */
export const failedToLoad = (failed: Failed): void => {
    const { failure, load, toasts, again } = failed;
    // Editing a failed post opens the composer and takes the post with its button away.
    const opener = failed.opener?.isConnected ? failed.opener : null;

    const retry = async (): Promise<void> => {
        try {
            await load();
        } catch {
            failedToLoad(failed);

            return;
        }
        if (again === undefined || opener?.isConnected === false) return;

        // What opens gives focus back to what has it now, and a press on a toast moved it.
        (opener as HTMLElement | null)?.focus?.();
        again();
    };

    toasts.show(`${failure}.`, "error", { label: "Retry", run: () => void retry() });
};
