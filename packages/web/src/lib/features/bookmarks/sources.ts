/**
 * Where the bookmarks page gets its statuses: its feed, its loader and what it does on opening.
 * @module
 */
import type { Client, PageQuery, Status } from "../../api/mod.ts";
import type { Feed } from "../../store/feed.ts";
import { openFeed } from "../profile/sources.ts";

/** The name of the bookmarks' feed in the store. */
export const BOOKMARKS = "bookmarks";

type BookmarkPage = Awaited<ReturnType<Client["bookmarks"]["list"]>>;

/**
 * Gets a page of the bookmarked statuses, latest bookmarked first. The server pages by the ids of
 * bookmarks, which only its links give, so each end of the feed goes on from the last page there.
 */
export const bookmarksLoader = (
    client: Pick<Client, "bookmarks">,
): (query: PageQuery) => Promise<readonly Status[]> => {
    const { bookmarks } = client;
    /** The page that each direction goes on from. */
    const ends: { next?: BookmarkPage; previous?: BookmarkPage } = {};
    let latest = 0;

    // The server leaves out what the viewer may no longer see, so a page before the end can be empty.
    const filled = async (
        page: BookmarkPage | undefined,
        step: "next" | "previous",
    ): Promise<BookmarkPage | undefined> => {
        while (page?.items.length === 0) page = await page[step]();

        return page;
    };

    const loadNewest = async (query: PageQuery): Promise<readonly Status[]> => {
        const load = ++latest;
        const page = await filled(await bookmarks.list(query), "next");
        // The feed drops the page if it was asked for again meanwhile.
        if (load === latest) ends.next = ends.previous = page;

        return page?.items ?? [];
    };

    return async ({ max_id, min_id, ...query }) => {
        if (max_id === undefined && min_id === undefined) return await loadNewest(query);

        const step = min_id === undefined ? "next" : "previous";
        const from = ends[step];
        const page = await filled(await from?.[step](), step);
        // The newest page may have loaded meanwhile, and paging goes on from that.
        if (page !== undefined && ends[step] === from) ends[step] = page;

        return page?.items ?? [];
    };
};

/** Drops from `feed` the statuses whose bookmark the viewer has removed. */
export const dropUnbookmarked = (
    feed: Pick<Feed, "ids" | "incoming" | "remove">,
    status: (id: string) => Pick<Status, "bookmarked"> | undefined,
): void => {
    feed.remove([...feed.ids, ...feed.incoming].filter((id) => status(id)?.bookmarked === false));
};

/**
 * What to do when the bookmarks open: get what was missed, after dropping the statuses no longer
 * bookmarked unless `keep`, as for a return by Back or Forward.
 */
export const openBookmarks = (
    feed: Pick<Feed, "ids" | "incoming" | "loading" | "remove" | "catchUp" | "loadNewest">,
    status: (id: string) => Pick<Status, "bookmarked"> | undefined,
    keep: boolean,
): Promise<void> => {
    if (!keep) dropUnbookmarked(feed, status);

    return openFeed(feed);
};
