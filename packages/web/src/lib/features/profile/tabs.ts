/**
 * The tabs of a profile and where each is in the address and the route tree.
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
