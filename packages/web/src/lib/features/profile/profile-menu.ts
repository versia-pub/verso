/**
 * What the items in a profile's menu say and do for the viewer's relationship with the account.
 * @module
 */
import type { Relationship } from "../../api/mod.ts";
import { durationLabel } from "../../ui/status/time.ts";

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

/** The "Add to list" item. */
export type ListsChoice = {
    /** Whether the viewer may add the account to a list, which the server allows once they follow it. */
    readonly enabled: boolean;
    /** The words on it. The ellipsis marks that it opens a panel. */
    readonly label: "Add to list…";
    /** Why it is off, when it is. */
    readonly hint?: "Follow to add to lists";
};

/** How long a mute lasts, and its length in seconds, where 0 is until it is undone. */
export const MUTE_DURATIONS: readonly { readonly label: string; readonly seconds: number }[] = [
    { label: "Forever", seconds: 0 },
    ...[3600, 86400, 604800].map((seconds) => ({ label: durationLabel(seconds), seconds })),
];

/**
 * The list, mute and block items for `relationship` with the account `handle`, like `@bob`.
 * Labels leave the handle to the menu's own name, so long handles fit; errors name it.
 */
export const profileMenu = (
    relationship: Pick<Relationship, "muting" | "blocking" | "following" | "requested">,
    handle: string,
): { readonly lists: ListsChoice; readonly mute: MenuChoice; readonly block: MenuChoice } => ({
    lists: relationship.following || relationship.requested
        ? { enabled: true, label: "Add to list…" }
        : { enabled: false, label: "Add to list…", hint: "Follow to add to lists" },
    mute: relationship.muting
        ? {
            action: "unmute",
            label: "Unmute",
            error: `Couldn't unmute ${handle}. Try again.`,
        }
        : {
            action: "mute",
            label: "Mute…",
            error: `Couldn't mute ${handle}. Try again.`,
        },
    block: relationship.blocking
        ? {
            action: "unblock",
            label: "Unblock",
            error: `Couldn't unblock ${handle}. Try again.`,
        }
        : {
            action: "block",
            label: "Block…",
            error: `Couldn't block ${handle}. Try again.`,
        },
});

/** What to tell the viewer when the server refuses to add the account, or take it out of a list. */
export const listError = (adding: boolean, handle: string, title: string): string =>
    adding
        ? `Couldn't add ${handle} to ${title}. Try again.`
        : `Couldn't remove ${handle} from ${title}. Try again.`;
