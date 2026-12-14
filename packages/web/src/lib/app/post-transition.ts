/** The route of a post's page, which has the post's id as its `id` parameter. */
export const POST_ROUTE = "/[acct=acct]/[id]";

type Target = { params: Record<string, string> | null; route: { id: string | null } } | null;

/** The parts of a navigation that decide which post travels. */
export type Move = {
    /** How far the back or forward button goes through the history: below zero is back. */
    delta?: number;
    from: Target;
    to: Target;
};

const postOf = (target: Target): string | undefined =>
    target?.route.id === POST_ROUTE ? target.params?.id : undefined;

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
