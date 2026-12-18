import type { Context } from "../kernel/context.ts";

/** Records that the local entity `id` was deleted as a `type`, at `deletedAt`, if it isn't yet. */
export const insertTombstone = async (
    ctx: Context,
    id: string,
    type: string,
    deletedAt: Date,
): Promise<void> => {
    await ctx.db.insertInto("deleted_entities")
        .values({ id, type, deleted_at: deletedAt })
        .onConflict((conflict) => conflict.doNothing())
        .execute();
};

/** Whether the local entity `id` was deleted as a `type`. */
export const tombstoneExists = async (ctx: Context, type: string, id: string): Promise<boolean> => {
    const row = await ctx.db.selectFrom("deleted_entities").select("id").where("id", "=", id)
        .where("type", "=", type).executeTakeFirst();

    return row !== undefined;
};

/** Deletes up to `limit` tombstones from `before` or earlier, and returns how many. */
export const deleteTombstoneBatch = async (
    ctx: Context,
    before: Date,
    limit: number,
): Promise<bigint> => {
    const deleted = await ctx.db.deleteFrom("deleted_entities")
        .where(
            "id",
            "in",
            ctx.db.selectFrom("deleted_entities").select("id").where("deleted_at", "<=", before)
                .limit(limit),
        )
        .executeTakeFirst();

    return deleted.numDeletedRows;
};
