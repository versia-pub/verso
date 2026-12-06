import type { Selectable } from "kysely";
import type { Context } from "../kernel/context.ts";
import type { IdempotencyKeysTable } from "./tables.ts";

/** A claimed `Idempotency-Key`, and what it posted once recorded. */
export type IdempotencyKeyRow = Selectable<IdempotencyKeysTable>;

/** What a claimed key posted: a status, or a scheduled status. */
export type Target = { readonly note_id: string } | { readonly scheduled_note_id: string };

/**
 * Deletes `accountId`'s key `key` if it was claimed at or before `expiredBefore`, or at or before
 * `abandonedBefore` and nothing has been recorded for it.
 */
export const deleteStaleKey = async (
    ctx: Context,
    accountId: string,
    key: string,
    expiredBefore: Date,
    abandonedBefore: Date,
): Promise<void> => {
    await ctx.db.deleteFrom("idempotency_keys")
        .where("account_id", "=", accountId)
        .where("key", "=", key)
        .where((eb) =>
            eb.or([
                eb("created_at", "<=", expiredBefore),
                eb.and([
                    eb("note_id", "is", null),
                    eb("scheduled_note_id", "is", null),
                    eb("created_at", "<=", abandonedBefore),
                ]),
            ])
        )
        .execute();
};

/** Claims `key` for `accountId` at `claimedAt`, unless it is claimed. Returns whether it was. */
export const insertKey = async (
    ctx: Context,
    accountId: string,
    key: string,
    claimedAt: Date,
): Promise<boolean> => {
    const row = await ctx.db.insertInto("idempotency_keys")
        .values({
            account_id: accountId,
            key,
            note_id: null,
            scheduled_note_id: null,
            created_at: claimedAt,
        })
        .onConflict((conflict) => conflict.columns(["account_id", "key"]).doNothing())
        .returning("key")
        .executeTakeFirst();

    return row !== undefined;
};

/** `accountId`'s claim of `key`, if there is one. */
export const findKey = (
    ctx: Context,
    accountId: string,
    key: string,
): Promise<IdempotencyKeyRow | undefined> =>
    ctx.db.selectFrom("idempotency_keys").selectAll()
        .where("account_id", "=", accountId)
        .where("key", "=", key)
        .executeTakeFirst();

/**
 * Sets what `accountId`'s claim of `key`, made at `claimedAt`, posted. Returns whether that claim
 * still exists.
 */
export const setKeyTarget = async (
    ctx: Context,
    accountId: string,
    key: string,
    claimedAt: Date,
    target: Target,
): Promise<boolean> => {
    const result = await ctx.db.updateTable("idempotency_keys")
        .set(target)
        .where("account_id", "=", accountId)
        .where("key", "=", key)
        .where("created_at", "=", claimedAt)
        .executeTakeFirst();

    return result.numUpdatedRows > 0n;
};

/** Deletes `accountId`'s claim of `key`, made at `claimedAt`, if nothing was recorded for it. */
export const deleteUnfinishedKey = async (
    ctx: Context,
    accountId: string,
    key: string,
    claimedAt: Date,
): Promise<void> => {
    await ctx.db.deleteFrom("idempotency_keys")
        .where("account_id", "=", accountId)
        .where("key", "=", key)
        .where("created_at", "=", claimedAt)
        .where("note_id", "is", null)
        .where("scheduled_note_id", "is", null)
        .execute();
};

/** Deletes the keys claimed at or before `before`. */
export const deleteKeysBefore = async (ctx: Context, before: Date): Promise<void> => {
    await ctx.db.deleteFrom("idempotency_keys").where("created_at", "<=", before).execute();
};
