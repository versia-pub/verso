/**
 * Feeds over a fake load, for the tests of `Feed`.
 * @module
 */
import type { PageQuery } from "../api/mod.ts";
import { Feed } from "./feed.ts";

/** A feed of statuses, and how many times it has changed. */
export const feedOf = (load: (query: PageQuery) => Promise<readonly string[]>): {
    feed: Feed;
    calls: { changed: number };
} => {
    const calls = { changed: 0 };
    const feed = new Feed("status", load, () => calls.changed++);

    return { feed, calls };
};

/** A feed of groups, whose cursors are its ids with a prefix. */
export const groupFeedOf = (load: (query: PageQuery) => Promise<readonly string[]>): Feed => {
    const cursors = {
        older: (id: string) => `older-${id}`,
        newer: (id: string) => `newer-${id}`,
    };

    return new Feed("group", load, () => {}, cursors);
};
