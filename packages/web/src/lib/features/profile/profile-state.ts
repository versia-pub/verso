/**
 * Whether a profile shows in full, and where its account moved to.
 * @module
 */
import type { Account } from "../../api/mod.ts";

/** What a profile shows: the full profile, a notice for an account moderators hid, or a suspension. */
export type ProfileState = "suspended" | "limited" | "shown";

/** What the viewer's relation to an account changes about its state. */
export type ProfileViewer = {
    /** Whether the account is the viewer's own. */
    readonly own: boolean;
    /** Whether the viewer follows the account. */
    readonly following: boolean;
    /** Whether the viewer chose to show the account's profile anyway. */
    readonly revealed: boolean;
};

/**
 * The state of the profile of `account` for a viewer. A limited account still shows to those who
 * own it, follow it or chose to see it.
 */
export const profileState = (
    account: Account,
    { own, following, revealed }: ProfileViewer,
): ProfileState => {
    if (account.suspended === true) return "suspended";
    if (account.limited === true && !own && !following && !revealed) return "limited";

    return "shown";
};

/** The account `account` moved to. A suspended account has none, as its details are hidden. */
export const movedTo = (account: Account): Account | undefined => {
    if (account.suspended === true) return undefined;

    return account.moved ?? undefined;
};
