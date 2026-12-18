import { z } from "zod";
import { type Body, Flag, Integer, Text } from "./fields.ts";

/**
 * What a role may let an account do, named as in Versia Server. `owner:` names cover the account's
 * own things, `read:` names cover viewing, and bare names cover everyone's. Names are only added
 * when a route checks them, since removing one would break configs that list it.
 */
export const permissions = [
    /** View accounts and their profiles. */
    "read:account",
    /** View who accounts follow, and who follows them. */
    "read:account_follows",
    /** View statuses, as their visibility allows. */
    "read:note",
    /** View who likes the statuses one may see. */
    "read:note_likes",
    /** View who boosts the statuses one may see. */
    "read:note_boosts",
    /** View who reacts to the statuses one may see, and with what. */
    "read:reaction",
    /** Change one's own profile and settings. */
    "owner:account",
    /** Follow and unfollow accounts. */
    "owner:follow",
    /** Block and unblock accounts, and see whom one blocks. */
    "owner:block",
    /** Mute and unmute accounts and threads, and see whom one mutes. */
    "owner:mute",
    /** Like statuses, and undo it. */
    "owner:like",
    /** Bookmark statuses, and see one's bookmarks. */
    "owner:bookmark",
    /** Make lists of accounts, and change them. */
    "owner:list",
    /** Filter statuses by keyword or by id, and change one's filters. */
    "owner:filter",
    /** Boost statuses, and undo it. */
    "owner:boost",
    /** React to statuses, and undo it. */
    "owner:reaction",
    /** Post and delete one's own statuses. */
    "owner:note",
    /** Upload media, and describe one's own. */
    "owner:media",
    /** Add one's own custom emojis, and change them. */
    "owner:emoji",
    /** View global custom emojis and one's own. */
    "read:emoji",
    /** Search accounts, statuses and hashtags. */
    "search",
    /** View and dismiss one's own notifications. */
    "owner:notification",
    /** Report accounts and statuses to the instance's moderators. */
    "owner:report",
    /**
     * See who blocks each account, which is otherwise only the blocker's to know, as moderators may
     * need to.
     */
    "blocks",
    /** View the public timelines even where config disables them. */
    "feeds",
    /** Add global custom emojis. */
    "emojis",
    /** Create, change and assign roles below one's own. */
    "roles",
    /** View every report, and resolve and reopen them. */
    "reports",
    /**
     * View every account as moderators see it, silence and suspend those below one's own highest
     * role, lift silences and suspensions, and delete suspended local users below it.
     */
    "accounts",
    /** View the instances Verso blocks, and block and unblock them. */
    "federation",
] as const;

export const Permission = z.enum(permissions, { error: "Unknown permission" });
export type Permission = z.infer<typeof Permission>;

/** A role's name: trimmed, and from 1 to 128 characters, as Versia Server allows. */
export const RoleName: z.ZodType<string, string> = z.string().trim().pipe(
    z.string().min(1, { error: "A role needs a name" }).pipe(Text(128)),
);

/** What a role is made of, as clients send it. */
const RoleFields = z.object({
    name: RoleName,
    /** Permission names, like `roles` or `owner:account`, each of which the viewer has. */
    permissions: z.array(Permission),
    /** Lower than the viewer's highest role's. Defaults to 0. */
    priority: Integer,
    description: z.string().trim().pipe(Text(1024)),
    /** Whether it is shown on the profiles of accounts that have it. */
    visible: Flag,
    /** A hex colour, like `#ff3838`, or empty for none. */
    color: z.union([
        z.literal(""),
        z.string().regex(/^#[0-9a-f]{6}$/i, { error: "Must be a hex colour, such as #ff3838" }),
    ]),
    /** The URL of an image for it, or `null` for none. */
    icon: z.url({ protocol: /^https?$/ }).nullable(),
});

/** The body of a request that creates a role. Only the name is required. */
export const RoleCreate = RoleFields.partial().required({ name: true });
export type RoleCreate = Body<typeof RoleCreate>;

/** The body of a request that changes a role. What is omitted stays as it was. */
export const RoleUpdate = RoleFields.partial();
export type RoleUpdate = Body<typeof RoleUpdate>;
