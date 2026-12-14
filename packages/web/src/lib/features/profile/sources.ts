/**
 * Where each tab of a profile gets its statuses: its feed and its loader.
 * @module
 */
import type { Account, Client, PageQuery, Status } from "../../api/mod.ts";
import type { Feed } from "../../store/feed.ts";

/** A tab of a profile. */
export type ProfileTab = "posts" | "replies" | "media";

/** The tabs of `account`'s profile, which has a media tab only if the account shows its media. */
export const profileTabs = (account: Pick<Account, "show_media">): readonly ProfileTab[] =>
    account.show_media ? ["posts", "replies", "media"] : ["posts", "replies"];

/** The name of the feed of a tab of the account `id` in the store. */
export const feedName = (id: string, tab: ProfileTab): string => `account:${id}:${tab}`;

/** The name of the feed of the statuses pinned to the profile of the account `id`. */
export const pinnedFeedName = (id: string): string => `account:${id}:pinned`;

/** Gets a page of the statuses of a tab of `account`, newest first. Boosts are kept. */
export const loader = (
    client: Pick<Client, "accounts">,
    account: Pick<Account, "id" | "show_media_replies">,
    tab: ProfileTab,
): (query: PageQuery) => Promise<readonly Status[]> => {
    const { accounts } = client;
    const extra = {
        posts: { exclude_replies: true },
        replies: {},
        media: {
            only_media: true,
            ...(account.show_media_replies ? {} : { exclude_replies: true }),
        },
    }[tab];

    return async (query) => (await accounts.statuses(account.id, { ...query, ...extra })).items;
};

/** Gets the statuses pinned to the profile of the account `id`. */
export const pinnedLoader = (
    client: Pick<Client, "accounts">,
    id: string,
): (query: PageQuery) => Promise<readonly Status[]> => {
    const { accounts } = client;

    return async (query) => (await accounts.statuses(id, { ...query, pinned: true })).items;
};

/**
 * What to do when a tab opens. A feed isn't streamed, so a loaded one gets what it missed. One
 * that is loading is left alone, so a list that loads its empty feed as it shows doesn't ask twice.
 */
export const openFeed = (
    feed: Pick<Feed, "ids" | "loading" | "catchUp" | "loadNewest">,
): Promise<void> => {
    if (feed.loading) return Promise.resolve();

    return feed.ids.length > 0 ? feed.catchUp() : feed.loadNewest();
};
