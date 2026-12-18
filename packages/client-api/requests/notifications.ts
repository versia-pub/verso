import { z } from "zod";
import { PolicyAction } from "../notification_policy.ts";
import { type Body, Ids } from "./fields.ts";

/** The 100-character cap on the id is longer than any id Verso makes. */
const Position = z.object({
    last_read_id: z.string().min(1).max(100).meta({
        description: "ID of the last status or notification read.",
    }),
}).optional();

/**
 * The body of a request that saves where the user read up to in timelines. Timelines left out keep
 * their position.
 * @see https://docs.joinmastodon.org/methods/markers/#create
 */
export const MarkersSave = z.object({ home: Position, notifications: Position });
export type MarkersSave = Body<typeof MarkersSave>;

/** What Mastodon says each part of a policy does, for accounts of the kind `of`. */
const actionDescription = (of: string) =>
    `Whether to \`accept\`, \`filter\` or \`drop\` notifications from ${of}. \`drop\` ` +
    "will prevent creation of the notification object altogether (without preventing the " +
    "underlying activity), `filter` will cause it to be marked as filtered, and `accept` will " +
    "not affect its processing.";

const Action = (of: string, extra = "") =>
    z.enum(PolicyAction.options).optional().meta({ description: actionDescription(of) + extra });

/**
 * The body of a request that changes the viewer's notification policy. Parts omitted stay as they
 * are.
 * @see https://docs.joinmastodon.org/methods/notifications/#update-the-filtering-policy-for-notifications
 */
export const NotificationPolicyUpdate = z.object({
    for_not_following: Action("accounts the user is not following"),
    for_not_followers: Action("accounts that are not following the user"),
    for_new_accounts: Action("accounts created in the past 30 days"),
    for_private_mentions: Action(
        "private mentions",
        " Replies to private mentions initiated by the user, as well as accounts the " +
            "user follows, are always allowed, regardless of this value.",
    ),
    for_limited_accounts: Action("accounts that were limited by a moderator"),
    for_bots: Action("accounts that are marked as bots"),
});
export type NotificationPolicyUpdate = Body<typeof NotificationPolicyUpdate>;

/** How many requests may be accepted or dismissed at once, which Mastodon doesn't limit. */
const bulkLimit = 100;

/**
 * The body of a request that accepts or dismisses several notification requests.
 * @see https://docs.joinmastodon.org/methods/notifications/#accept-multiple-requests
 */
export const NotificationRequestIds = z.object({
    id: Ids(bulkLimit).meta({
        description: "The IDs of the notification requests in the database.",
    }),
});
export type NotificationRequestIds = Body<typeof NotificationRequestIds>;
