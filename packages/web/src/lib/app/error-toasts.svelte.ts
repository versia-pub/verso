/**
 * The toasts that say why the account or the instance couldn't be checked.
 * @module
 */
import { untrack } from "svelte";
import type { Session } from "../session/state.svelte.ts";
import type { Toasts } from "../ui/toasts.ts";
import type { InstanceState } from "./instance.svelte.ts";

type Options = {
    readonly session: Session;
    readonly instance: InstanceState;
    readonly toasts: Toasts;
};

/**
 * Keeps a toast up for each error of `session` and `instance` that has another cause than no
 * connection, which has a toast of its own.
 */
export const toastErrors = ({ session, instance, toasts }: Options): void => {
    const show = (error: () => string | undefined, retry: () => (() => void) | undefined) => {
        const message = $derived(error());

        $effect(() => {
            if (message === undefined) return;

            const id = untrack(() => {
                const run = retry();

                return toasts.show(message, "error", run && { label: "Retry", run });
            });

            return () => toasts.dismiss(id);
        });
    };

    show(
        () => session.unreached ? undefined : session.error,
        () => session.signedIn && !session.confirmed ? () => void session.retry() : undefined,
    );
    show(
        // A load keeps the last error until it ends, so it is hidden meanwhile, to show if it fails again.
        () => instance.loading || instance.unreached ? undefined : instance.error,
        () => () => void instance.load(),
    );
};
