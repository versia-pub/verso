/**
 * How the viewer is drawn in the app's own controls.
 * @module
 */
import type { Session } from "../session/state.svelte.ts";
import { nameOf } from "./status/name.ts";

/** The viewer's name and picture, or their stored handle alone until the account has loaded. */
export const viewerOf = (
    { account, current }: Pick<Session, "account" | "current">,
): { readonly name: string; readonly src?: string } | undefined => {
    if (account !== undefined) return { name: nameOf(account), src: account.avatar_static };

    return current && { name: current.acct };
};
