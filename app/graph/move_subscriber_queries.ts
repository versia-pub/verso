import type { Context } from "../kernel/context.ts";

/** The key of a recorded subscriber. */
export type MoveSubscriberKey = {
    readonly account_id: string;
    readonly host: string;
    readonly remote_id: string;
};

/** Whether `accountId` records the account `remoteId` on `host` as a subscriber. */
export const hasMoveSubscriber = async (
    ctx: Context,
    accountId: string,
    host: string,
    remoteId: string,
): Promise<boolean> => {
    const row = await ctx.db.selectFrom("move_subscribers").select("account_id")
        .where("account_id", "=", accountId)
        .where("host", "=", host)
        .where("remote_id", "=", remoteId)
        .executeTakeFirst();

    return row !== undefined;
};

/** Records the account `remoteId` on `host` as a subscriber of `accountId`, if it isn't yet. */
export const insertMoveSubscriber = async (
    ctx: Context,
    accountId: string,
    host: string,
    remoteId: string,
    createdAt: Date,
): Promise<void> => {
    await ctx.db.insertInto("move_subscribers")
        .values({ account_id: accountId, host, remote_id: remoteId, created_at: createdAt })
        .onConflict((conflict) => conflict.doNothing())
        .execute();
};

/** Up to `limit` of the subscribers recorded at or before `before`. */
export const selectMoveSubscribersBefore = (
    ctx: Context,
    before: Date,
    limit: number,
): Promise<MoveSubscriberKey[]> =>
    ctx.db.selectFrom("move_subscribers")
        .select(["account_id", "host", "remote_id"])
        .where("created_at", "<=", before)
        .limit(limit)
        .execute();

/** Deletes the subscribers `keys`. */
export const deleteMoveSubscribers = async (
    ctx: Context,
    keys: readonly MoveSubscriberKey[],
): Promise<void> => {
    await ctx.db.deleteFrom("move_subscribers")
        .where((eb) =>
            eb.or(keys.map((key) =>
                eb.and({
                    account_id: key.account_id,
                    host: key.host,
                    remote_id: key.remote_id,
                })
            ))
        )
        .execute();
};
