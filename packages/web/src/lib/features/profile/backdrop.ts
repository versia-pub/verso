/**
 * Whether this device hides profile backgrounds, and the background an account shows.
 * @module
 */
import { z } from "zod";
import type { Account } from "../../api/mod.ts";
import type { KeyValueStore } from "../../session/context.ts";
import { type Stored, stored } from "../../session/stored.ts";

/** Whether the viewer turned profile backgrounds off on this device, which is no until they do. */
export const hiddenBackdrops = (store: KeyValueStore): Stored<boolean> =>
    stored(store, "verso.hide-backgrounds", z.boolean(), false);

/** The background of `account`, if the viewer hides none and the profile is `shown`. */
export const backdropOf = (
    account: Pick<Account, "background">,
    options: { readonly hidden: boolean; readonly shown: boolean },
): string | undefined => {
    const { background } = account;

    if (options.hidden || !options.shown || !background) return;

    return background;
};
