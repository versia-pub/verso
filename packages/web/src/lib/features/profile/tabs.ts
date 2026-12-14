/**
 * The tabs of a profile and its follow lists, and where each is in the address and the route tree.
 * @module
 */
import type { ProfileTab } from "./sources.ts";

/** The end of the path of each tab, after the account. */
const SUFFIXES: Record<ProfileTab, string> = {
    posts: "",
    replies: "/with_replies",
    media: "/media",
};

/** The label of each tab. */
export const TAB_LABELS: Record<ProfileTab, string> = {
    posts: "Posts",
    replies: "Posts & replies",
    media: "Media",
};

/** What each tab says when it has no statuses. */
export const TAB_EMPTY: Record<ProfileTab, string> = {
    posts: "No posts yet.",
    replies: "No posts or replies yet.",
    media: "No media yet.",
};

/** The path of a tab of the account `acct`, as the route has it, like `@bob@b.example`. */
export const tabHref = (acct: string, tab: ProfileTab): string => `/${acct}${SUFFIXES[tab]}`;

/** The tab at a route id, which is the account's own route for the posts tab. */
export const tabOfRoute = (routeId: string | null): ProfileTab => {
    if (routeId?.endsWith(SUFFIXES.replies)) return "replies";
    if (routeId?.endsWith(SUFFIXES.media)) return "media";

    return "posts";
};

/** The two lists of the accounts that follow an account and that it follows. */
export type FollowSide = "followers" | "following";

/** The label of each follow list. */
export const SIDE_LABELS: Record<FollowSide, string> = {
    followers: "Followers",
    following: "Following",
};

/** The follow lists, in the order they are shown. */
export const SIDES: readonly FollowSide[] = ["followers", "following"];

/** The path of a follow list of the account `acct`, as the route has it. */
export const sideHref = (acct: string, side: FollowSide): string => `/${acct}/${side}`;

/** The follow list at a route id, if it is one. */
export const sideOfRoute = (routeId: string | null): FollowSide | undefined =>
    SIDES.find((side) => routeId?.endsWith(`/${side}`));
