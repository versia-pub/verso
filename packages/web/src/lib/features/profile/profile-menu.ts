/**
 * What the items in a profile's menu say and do for the viewer's relationship with the account.
 * @module
 */
import type { Relationship } from "../../api/mod.ts";

/** What choosing an item does. */
export type MenuAction = "mute" | "unmute" | "block" | "unblock";

/** An item in the menu. */
export type MenuChoice = {
    readonly action: MenuAction;
    /** The words on it. An ellipsis marks one that asks first. */
    readonly label: string;
    /** What to tell the viewer when the server refuses. */
    readonly error: string;
};

/** How long a mute lasts, and its length in seconds, where 0 is until it is undone. */
export const MUTE_DURATIONS: readonly { readonly label: string; readonly seconds: number }[] = [
    { label: "Forever", seconds: 0 },
    { label: "1 hour", seconds: 3600 },
    { label: "1 day", seconds: 86400 },
    { label: "7 days", seconds: 604800 },
];

/** The mute and block items for `relationship` with the account `handle`, like `@bob`. */
export const profileMenu = (
    relationship: Pick<Relationship, "muting" | "blocking">,
    handle: string,
): { readonly mute: MenuChoice; readonly block: MenuChoice } => ({
    mute: relationship.muting
        ? {
            action: "unmute",
            label: `Unmute ${handle}`,
            error: `Couldn't unmute ${handle}. Try again.`,
        }
        : {
            action: "mute",
            label: `Mute ${handle}…`,
            error: `Couldn't mute ${handle}. Try again.`,
        },
    block: relationship.blocking
        ? {
            action: "unblock",
            label: `Unblock ${handle}`,
            error: `Couldn't unblock ${handle}. Try again.`,
        }
        : {
            action: "block",
            label: `Block ${handle}…`,
            error: `Couldn't block ${handle}. Try again.`,
        },
});
