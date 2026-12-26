/**
 * Dialogs whose code loads the first time one is asked for.
 * @module
 */
import { messageOf } from "../errors.ts";
import type { Toasts } from "../ui/toasts.ts";

type Options<C> = {
    /** Whether the dialog should be open. */
    asked: () => boolean;
    load: () => Promise<{ default: C }>;
    /** What a toast says before the reason, when loading fails. */
    failure: string;
    /** Takes the request back when loading fails, unless the viewer already has. */
    close: () => void;
    toasts: Pick<Toasts, "show">;
};

/** A dialog's component, imported the first time it is asked for and kept from then on. */
export const lazyDialog = <C>(options: Options<C>): { readonly component: C | undefined } => {
    const { load, failure, close, toasts } = options;
    let component = $state.raw<C>();
    // A new target while the import is pending must not report its failure twice.
    const asked = $derived(options.asked());

    $effect(() => {
        if (!asked || component !== undefined) return;

        let dropped = false;
        load().then(
            (module) => {
                component = module.default;
            },
            (thrown: unknown) => {
                if (dropped) return;

                toasts.show(`${failure}: ${messageOf(thrown)}`, "error");
                close();
            },
        );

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
