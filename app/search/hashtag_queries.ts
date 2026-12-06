/**
 * Finding hashtags, and how much they were used. Its queries read the hashtags, the hashtags
 * statuses use, and the statuses, directly.
 * @module
 */
import { type Expression, type RawBuilder, sql, type SqlBool } from "kysely";
import { usesSqlite } from "../db/columns.ts";
import { notSuspendedOrSilenced } from "../graph/excluded_queries.ts";
import { dayMs } from "../kernel/clock.ts";
import type { Context } from "../kernel/context.ts";
import { firstIdAt } from "../kernel/ids.ts";
import type { Visibility } from "../kernel/visibility.ts";

/**
 * Whether a hashtag's name starts with `start`, in a way its index can use. SQLite's `LIKE` ignores
 * case, which its index can't, so SQLite uses `GLOB`. Wildcards in `start` match themselves, since
 * `_` is common in hashtags.
 */
const startsWith = (ctx: Pick<Context, "db">, start: string): Expression<SqlBool> => {
    if (usesSqlite(ctx.db)) {
        const pattern = `${start.replaceAll(/[*?[]/g, (character) => `[${character}]`)}*`;

        return sql<SqlBool>`tags.name GLOB ${pattern}`;
    }

    const pattern = `${start.replaceAll(/[\\%_]/g, (character) => `\\${character}`)}%`;

    return sql<SqlBool>`tags.name LIKE ${pattern} ESCAPE '\\'`;
};

/**
 * Up to `limit` hashtags, after the first `offset`, that start with `start` and are used by a
 * public or unlisted status, shortest first, as Mastodon lists them. Hashtags used only where few
 * can see them stay unknown. With `reviewedOnly`, only those an admin reviewed, or named `start`.
 * @see https://github.com/mastodon/mastodon/blob/v4.7.0/app/models/tag.rb
 */
export const hashtagsStartingWith = async (
    ctx: Pick<Context, "db">,
    start: string,
    limit: number,
    offset: number,
    reviewedOnly = false,
): Promise<string[]> => {
    const rows = await ctx.db.selectFrom("tags")
        .select("tags.name")
        .where(startsWith(ctx, start))
        .$if(
            reviewedOnly,
            (query) =>
                query.where((eb) =>
                    eb.or([eb("tags.trendable", "is not", null), eb("tags.name", "=", start)])
                ),
        )
        .where(({ exists, selectFrom }) =>
            exists(
                selectFrom("note_tags")
                    .innerJoin("notes", "notes.id", "note_tags.note_id")
                    .select("note_tags.note_id")
                    .whereRef("note_tags.name", "=", "tags.name")
                    .where("notes.visibility", "in", ["public", "unlisted"]),
            )
        )
        .orderBy(sql`length(tags.name)`)
        .orderBy("tags.name")
        .limit(limit)
        .offset(offset)
        .execute();

    return rows.map((row) => row.name);
};

/** How many statuses used a hashtag on one of the days asked about, and how many accounts. */
export type HashtagDay = {
    readonly name: string;
    /** Which of the days. */
    readonly day: number;
    readonly uses: number;
    readonly accounts: number;
};

/** Which of `days` a status is from, by the newest it is after, as an index into them. */
export const dayOf = (days: readonly Date[]): RawBuilder<number> =>
    sql<number>`CASE ${
        sql.join(
            days.map((start, i) => sql`WHEN notes.created_at >= ${start} THEN ${sql.lit(i)}`),
            sql` `,
        )
    } END`;

/**
 * How statuses of the visibilities `visibilities`, public and unlisted unless said otherwise, used
 * each of `names` on each of the days that start at `days`, newest first, each a day long. Days
 * they weren't used are left out, and so are statuses by suspended or silenced accounts, which
 * Mastodon doesn't count.
 *
 * Only statuses whose ids are from the oldest day on are counted, so that the hashtags' index
 * reads only those, not every use there ever was. Ids have the time a status was made, except a
 * remote status dated after it arrived, whose id has when it arrived, so one of those that arrived
 * before the oldest day isn't counted.
 * @see https://github.com/mastodon/mastodon/blob/v4.7.0/app/models/trends/tags.rb
 */
export const hashtagUses = async (
    ctx: Pick<Context, "db">,
    names: readonly string[],
    days: readonly Date[],
    visibilities: readonly Visibility[] = ["public", "unlisted"],
): Promise<HashtagDay[]> => {
    const newest = days.at(0);
    const oldest = days.at(-1);
    if (names.length === 0 || newest === undefined || oldest === undefined) return [];

    const day = dayOf(days);
    const rows = await ctx.db.selectFrom("note_tags")
        .innerJoin("notes", "notes.id", "note_tags.note_id")
        .select((eb) => [
            "note_tags.name",
            day.as("day"),
            eb.fn.countAll<number | string | bigint>().as("uses"),
            eb.fn.count<number | string | bigint>("notes.account_id").distinct().as("accounts"),
        ])
        .where("note_tags.name", "in", names)
        .where("note_tags.note_id", ">=", firstIdAt(oldest))
        .where("notes.visibility", "in", visibilities)
        .where(notSuspendedOrSilenced(ctx, "notes.account_id"))
        .where("notes.created_at", ">=", oldest)
        .where("notes.created_at", "<", new Date(newest.getTime() + dayMs))
        .groupBy(["note_tags.name", sql`day`])
        .execute();

    return rows.map((row) => ({
        name: row.name,
        day: Number(row.day),
        uses: Number(row.uses),
        accounts: Number(row.accounts),
    }));
};
