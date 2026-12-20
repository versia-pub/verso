/**
 * The background an account shows.
 * @module
 */
import type { Account } from "../../api/mod.ts";

/** The background of `account`, if the viewer hides none and the profile is `shown`. */
export const backdropOf = (
    account: Pick<Account, "background">,
    options: { readonly hidden: boolean; readonly shown: boolean },
): string | undefined => {
    const { background } = account;

    if (options.hidden || !options.shown || !background) return;

    return background;
};
