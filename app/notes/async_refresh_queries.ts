import type { Selectable } from "kysely";
import type { Context } from "../kernel/context.ts";
import type { AsyncRefreshesTable } from "./tables.ts";

/** A refresh, as stored. */
export type AsyncRefreshRow = Selectable<AsyncRefreshesTable>;

/** The refresh `id`, if there is one. */
export const selectRefresh = (ctx: Context, id: string): Promise<AsyncRefreshRow | undefined> =>
    ctx.db.selectFrom("async_refreshes").selectAll()
        .where("id", "=", id)
        .executeTakeFirst();

/**
 * Deletes the refreshes that started at or before `startedBefore` and are still running, and those
 * that finished at or before `finishedBefore`.
 */
export const deleteExpiredRefreshes = async (
    ctx: Context,
    startedBefore: Date,
    finishedBefore: Date,
): Promise<void> => {
    await ctx.db.deleteFrom("async_refreshes")
        .where((eb) =>
            eb.or([
                eb.and([
                    eb("finished_at", "is", null),
                    eb("started_at", "<=", startedBefore),
                ]),
                eb("finished_at", "<=", finishedBefore),
            ])
        )
        .execute();
};

/** Stores the refresh `id` as running with no results, started at `startedAt`. */
export const upsertRunningRefresh = async (
    ctx: Context,
    id: string,
    startedAt: Date,
): Promise<void> => {
    await ctx.db.insertInto("async_refreshes")
        .values({ id, started_at: startedAt, finished_at: null, result_count: 0 })
        .onConflict((conflict) =>
            conflict.column("id").doUpdateSet({
                started_at: startedAt,
                finished_at: null,
                result_count: 0,
            })
        )
        .execute();
};

/** Adds `count` to the results of the refresh `id`, if there is one. */
export const addRefreshResults = async (
    ctx: Context,
    id: string,
    count: number,
): Promise<void> => {
    await ctx.db.updateTable("async_refreshes")
        .set((eb) => ({ result_count: eb("result_count", "+", count) }))
        .where("id", "=", id)
        .execute();
};

/** Marks the refresh `id` finished at `finishedAt`, if there is one that is running. */
export const markRefreshFinished = async (
    ctx: Context,
    id: string,
    finishedAt: Date,
): Promise<void> => {
    await ctx.db.updateTable("async_refreshes")
        .set({ finished_at: finishedAt })
        .where("id", "=", id)
        .where("finished_at", "is", null)
        .execute();
};
