/**
 * Dialogs whose code loads the first time one is asked for.
 * @module
 */
import { failedToLoad } from "../ui/failed-to-load.ts";
import type { Toasts } from "../ui/toasts.ts";

type Options<C> = {
    /** Whether the dialog should be open. */
    asked: () => boolean;
    load: () => Promise<{ default: C }>;
    /** What a toast says when loading fails, without its full stop. */
    failure: string;
    /** Takes the request back when loading fails, unless the viewer already has. */
    close: () => void;
    /** Gives what would ask for the same dialog again. It is read before `close`. */
    again?: () => (() => void) | undefined;
    toasts: Pick<Toasts, "show">;
};

/** A dialog's component, imported the first time it is asked for and kept from then on. */
export const lazyDialog = <C>(options: Options<C>): { readonly component: C | undefined } => {
    const { load, failure, close, again, toasts } = options;
    let component = $state.raw<C>();
    // A new target while the import is pending must not report its failure twice.
    const asked = $derived(options.asked());

    const loadComponent = async (): Promise<void> => {
        component = (await load()).default;
    };

    $effect(() => {
        if (!asked || component !== undefined) return;

        let dropped = false;
        const opener = globalThis.document?.activeElement ?? null;
        loadComponent().catch(() => {
            if (dropped) return;

            failedToLoad({ failure, load: loadComponent, toasts, opener, again: again?.() });
            close();
        });

        return () => {
            dropped = true;
        };
    });

    return {
        get component() {
            return component;
        },
    };
};
