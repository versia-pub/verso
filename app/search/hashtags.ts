/**
 * Finding hashtags by how they start.
 * @see https://github.com/mastodon/mastodon/blob/v4.7.0/app/services/tag_search_service.rb
 * @module
 */
import type { Tag } from "@versia/client-api";
import { dayMs } from "../kernel/clock.ts";
import type { Context } from "../kernel/context.ts";
import { featuredTagsAmong } from "../tags/featured_tag_queries.ts";
import { followedTagsAmong } from "../tags/tag_follow_queries.ts";
import { displayNamesOf } from "../tags/tag_queries.ts";
import { hashtagsStartingWith, hashtagUses } from "./hashtag_queries.ts";

/** A search for hashtags. */
export type HashtagSearch = {
    /** A hashtag's start, with or without its `#`. */
    readonly query: string;
    readonly limit: number;
    readonly offset: number;
    /** Whether to find only the hashtags an admin reviewed, and the one named by the query. */
    readonly excludeUnreviewed?: boolean;
};

/** The names of the hashtags `search` finds, in lower case. */
export const searchHashtags = async (ctx: Context, search: HashtagSearch): Promise<string[]> => {
    const start = search.query.trim().replace(/^#/, "").toLowerCase();
    if (start === "") return [];

    return await hashtagsStartingWith(
        ctx,
        start,
        search.limit,
        search.offset,
        search.excludeUnreviewed,
    );
};

/**
 * The hashtags `names`, each by the name it was first written with, with how it was used on each of
 * the past week's days, today first, in UTC. Its id is its name in lower case. A signed-in viewer,
 * `viewerId`, is told whether they follow and feature it.
 */
export const renderHashtags = async (
    ctx: Context,
    names: readonly string[],
    viewerId: string | null,
): Promise<Tag[]> => {
    const today = Math.floor(ctx.clock.now().getTime() / dayMs) * dayMs;
    const days = Array.from({ length: 7 }, (_, i) => new Date(today - i * dayMs));
    const displayNames = await displayNamesOf(ctx, names);
    const uses = new Map(
        (await hashtagUses(ctx, names, days)).map((used) => [`${used.name} ${used.day}`, used]),
    );
    const followed = viewerId === null ? null : await followedTagsAmong(ctx, viewerId, names);
    const featured = viewerId === null ? null : await featuredTagsAmong(ctx, viewerId, names);

    return names.map((name) => ({
        id: name,
        name: displayNames.get(name) ?? name,
        url: ctx.urls.url`/tags/${name}`,
        history: days.map((day, i) => {
            const used = uses.get(`${name} ${i}`);
            return {
                day: String(day.getTime() / 1000),
                uses: String(used?.uses ?? 0),
                accounts: String(used?.accounts ?? 0),
            };
        }),
        ...followed && { following: followed.has(name) },
        ...featured && { featuring: featured.has(name) },
    }));
};
