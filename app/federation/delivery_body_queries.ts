import type { SelectQueryBuilder } from "kysely";
import type { Database } from "../db/database.ts";
import { locking } from "../db/locking.ts";
import type { Context } from "../kernel/context.ts";

/** Stores the entity `body` under `id`, queued at `createdAt`, with the ids it is dropped by. */
export const insertDeliveryBody = async (
    ctx: Context,
    body: {
        id: string;
        body: string;
        createdAt: Date;
        entityId: string | null;
        authorId: string | null;
    },
): Promise<void> => {
    await ctx.db.insertInto("delivery_bodies")
        .values({
            id: body.id,
            body: body.body,
            created_at: body.createdAt,
            entity_id: body.entityId,
            author_id: body.authorId,
        })
        .execute();
};

/** Deletes the stored entities with the entity id `entityId`. */
export const deleteDeliveryBodiesOfEntity = async (
    ctx: Context,
    entityId: string,
): Promise<void> => {
    await ctx.db.deleteFrom("delivery_bodies").where("entity_id", "=", entityId).execute();
};

/** Deletes the stored entities by the local account `accountId`. */
export const deleteDeliveryBodiesBy = async (ctx: Context, accountId: string): Promise<void> => {
    await ctx.db.deleteFrom("delivery_bodies").where("author_id", "=", accountId).execute();
};

/** The body and queue time of the stored entity `id`, if it is still stored. */
export const selectDeliveryBody = (
    ctx: Context,
    id: string,
): Promise<{ body: string; created_at: Date } | undefined> =>
    ctx.db.selectFrom("delivery_bodies").select(["body", "created_at"])
        .where("id", "=", id).executeTakeFirst();

/** Locks the stored entity `id` until the transaction ends, and returns its id, if it is stored. */
export const lockDeliveryBody = (ctx: Context, id: string): Promise<{ id: string } | undefined> =>
    locking(
        ctx.db,
        ctx.db.selectFrom("delivery_bodies").select("id").where("id", "=", id),
    ).executeTakeFirst();

/** Deletes the stored entity `id`. */
export const deleteDeliveryBody = async (ctx: Context, id: string): Promise<void> => {
    await ctx.db.deleteFrom("delivery_bodies").where("id", "=", id).execute();
};

/** The entities queued at or before `before`. Exported for the tests of its query plan. */
export const expiredDeliveryBodies = (
    ctx: Context,
    before: Date,
): SelectQueryBuilder<Database, "delivery_bodies", { id: string }> =>
    ctx.db.selectFrom("delivery_bodies").select("id").where("created_at", "<=", before);

/** Deletes up to `limit` entities queued at or before `before`, and returns how many. */
export const deleteExpiredDeliveryBodyBatch = async (
    ctx: Context,
    before: Date,
    limit: number,
): Promise<bigint> => {
    const deleted = await ctx.db.deleteFrom("delivery_bodies")
        .where("id", "in", expiredDeliveryBodies(ctx, before).limit(limit))
        .executeTakeFirst();

    return deleted.numDeletedRows;
};
