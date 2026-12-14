import { avatarKey } from "../ui/avatar-key.ts";

/** The route of a post's page, which has the post's id as its `id` parameter. */
export const POST_ROUTE = "/[acct=acct]/[id]";

/** The routes of a profile's pages, which have the account's address as their `acct` parameter. */
export const PROFILE_ROUTES: readonly string[] = [
    "/[acct=acct]/(profile)",
    "/[acct=acct]/(profile)/with_replies",
    "/[acct=acct]/(profile)/media",
    "/[acct=acct]/(profile)/followers",
    "/[acct=acct]/(profile)/following",
];

type Target = { params: Record<string, string> | null; route: { id: string | null } } | null;

/** The parts of a navigation that decide what travels. */
export type Move = {
    /** How far the back or forward button goes through the history: below zero is back. */
    delta?: number;
    from: Target;
    to: Target;
};

/** What travels between the pages of a navigation: a post by its id, or an avatar by its key. */
export type Travel = { post: string } | { avatar: string };

const postOf = (target: Target): string | undefined =>
    target?.route.id === POST_ROUTE ? target.params?.id : undefined;

const profileOf = (target: Target): string | undefined => {
    const acct = target?.params?.acct;

    return target !== null && target.route.id !== null &&
            PROFILE_ROUTES.includes(target.route.id) &&
            acct !== undefined
        ? avatarKey(acct)
        : undefined;
};

/**
 * The id of the post that travels between the pages of a navigation, or `undefined` when neither
 * is a post's page. It is the post opened, or the post left for a page that isn't a post's. Going
 * back between two posts' pages reverses the way in, so it is the post left.
 */
export const travellingPost = ({ delta = 0, from, to }: Move): string | undefined => {
    const left = postOf(from);
    const opened = postOf(to);
    if (left === opened) return undefined;
    if (opened === undefined) return left;
    if (left !== undefined && delta < 0) return left;

    return opened;
};

/**
 * What travels between the pages of a navigation. Opening another account's profile moves its
 * avatar, and going back from a profile reverses that, even where a post's page is on the other
 * side. Between the tabs of one profile nothing travels. Anything else moves a post, if there is
 * one.
 */
export const travelling = (move: Move): Travel | undefined => {
    const left = profileOf(move.from);
    const opened = profileOf(move.to);

    if (left === opened && left !== undefined) return undefined;

    const avatar = (move.delta ?? 0) < 0 ? left : opened;
    if (avatar !== undefined) return { avatar };

    const post = travellingPost(move);

    return post === undefined ? undefined : { post };
};
