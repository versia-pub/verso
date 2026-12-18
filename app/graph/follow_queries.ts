import type { Selectable, SelectQueryBuilder } from "kysely";
import { batchesOf } from "../db/batches.ts";
import { countAll, readCount } from "../db/count.ts";
import { type PageBounds, readPage } from "../db/paging.ts";
import type { Database } from "../db/database.ts";
import type { Context } from "../kernel/context.ts";
import type { FollowsTable } from "./tables.ts";
import { deleteEndorsement } from "./endorsement_queries.ts";

export type FollowRow = Selectable<FollowsTable>;

/** Accounts given as a subquery, from whichever table, for another module's query to use. */
export type AccountIdQuery = SelectQueryBuilder<Database, keyof Database, { account_id: string }>;

/** How a follower wants to see the account they follow. Omitted options stay as they are. */
export type FollowOptions = {
    readonly showReblogs?: boolean;
    readonly notify?: boolean;
    /** `null` for all. */
    readonly languages?: readonly string[] | null;
};

const columnsOf = (options: FollowOptions) => ({
    show_reblogs: options.showReblogs,
    notify: options.notify,
    languages: options.languages && [...options.languages],
});

/**
 * Adds a follow, unless the follower already follows or has requested to follow the followee.
 * Returns it if it was added.
 */
export const insertFollow = async (
    ctx: Context,
    follow: {
        readonly followerId: string;
        readonly followeeId: string;
        readonly accepted: boolean;
        readonly options: FollowOptions;
    },
): Promise<FollowRow | undefined> =>
    await ctx.db.insertInto("follows")
        .values({
            id: ctx.ids(),
            follower_id: follow.followerId,
            followee_id: follow.followeeId,
            accepted: follow.accepted,
            ...columnsOf(follow.options),
            created_at: ctx.clock.now(),
        })
        .onConflict((conflict) => conflict.columns(["follower_id", "followee_id"]).doNothing())
        .returningAll()
        .executeTakeFirst();

/** Updates how a follower sees an account they follow or have requested to follow. */
export const updateFollowOptions = async (
    ctx: Context,
    followerId: string,
    followeeId: string,
    options: FollowOptions,
): Promise<void> => {
    const changes = columnsOf(options);
    // Kysely omits the columns set to `undefined`, and an update must set something.
    if (Object.values(changes).every((value) => value === undefined)) return;

    await ctx.db.updateTable("follows")
        .set(changes)
        .where("follower_id", "=", followerId)
        .where("followee_id", "=", followeeId)
        .execute();
};

/** Accepts a follow request. Returns whether there was one, rather than a follow or nothing. */
export const acceptPendingFollow = async (
    ctx: Context,
    followerId: string,
    followeeId: string,
): Promise<boolean> => {
    const { numUpdatedRows } = await ctx.db.updateTable("follows")
        .set({ accepted: true })
        .where("follower_id", "=", followerId)
        .where("followee_id", "=", followeeId)
        .where("accepted", "=", false)
        .executeTakeFirst();

    return numUpdatedRows > 0n;
};

/**
 * Removes a follow or a follow request, and returns it, if there was one. With `accepted`, it only
 * removes a follow, or only a request. The follower no longer features the followee.
 */
export const deleteFollow = async (
    ctx: Context,
    followerId: string,
    followeeId: string,
    accepted?: boolean,
): Promise<FollowRow | undefined> => {
    let query = ctx.db.deleteFrom("follows")
        .where("follower_id", "=", followerId)
        .where("followee_id", "=", followeeId);
    if (accepted !== undefined) query = query.where("accepted", "=", accepted);

    const removed = await query.returningAll().executeTakeFirst();
    if (removed?.accepted) await deleteEndorsement(ctx, followerId, followeeId);

    return removed;
};

/** The follows and follow requests from `followerId` to any of `followeeIds`. */
export const followsFrom = async (
    ctx: Context,
    followerId: string,
    followeeIds: readonly string[],
): Promise<FollowRow[]> =>
    followeeIds.length === 0 ? [] : await ctx.db.selectFrom("follows")
        .selectAll()
        .where("follower_id", "=", followerId)
        .where("followee_id", "in", followeeIds)
        .execute();

/**
 * Up to `limit` of the follows to `followeeId` from local accounts, accepted ones only, by follower
 * id, from after `afterId`.
 */
export const localFollowsOf = async (
    ctx: Context,
    followeeId: string,
    afterId: string,
    limit: number,
): Promise<FollowRow[]> =>
    await ctx.db.selectFrom("follows")
        .innerJoin("accounts", "accounts.id", "follows.follower_id")
        .selectAll("follows")
        .where("follows.followee_id", "=", followeeId)
        .where("follows.accepted", "=", true)
        .where("accounts.instance_id", "is", null)
        .where("follows.follower_id", ">", afterId)
        .orderBy("follows.follower_id")
        .limit(limit)
        .execute();

/** The follows and follow requests to `followeeId` from any of `followerIds`. */
export const followsOf = async (
    ctx: Context,
    followeeId: string,
    followerIds: readonly string[],
): Promise<FollowRow[]> =>
    followerIds.length === 0 ? [] : await ctx.db.selectFrom("follows")
        .selectAll()
        .where("followee_id", "=", followeeId)
        .where("follower_id", "in", followerIds)
        .execute();

/** An account's followers, or the accounts it follows. */
export type FollowSide = "followers" | "following";

/**
 * An account's followers, the accounts it follows, or the accounts that have requested to follow
 * it.
 */
export type FollowList = FollowSide | "requests";

/**
 * For each list, the column naming the account it belongs to, the one naming who is listed, and
 * whether its follows are accepted.
 */
const lists = {
    followers: { of: "followee_id", listed: "follower_id", accepted: true },
    following: { of: "follower_id", listed: "followee_id", accepted: true },
    requests: { of: "followee_id", listed: "follower_id", accepted: false },
} as const;

const listed = (ctx: Context, list: FollowList, accountId: string) =>
    ctx.db.selectFrom("follows")
        .where(lists[list].of, "=", accountId)
        .where("accepted", "=", lists[list].accepted);

/**
 * A page of one of an account's lists, newest first, each as the follow's id, which pages are
 * counted by, and the listed account's id.
 */
export const followPage = async (
    ctx: Context,
    list: FollowList,
    accountId: string,
    page: PageBounds,
): Promise<{ id: string; account_id: string }[]> =>
    await readPage(
        listed(ctx, list, accountId).select(["id", `${lists[list].listed} as account_id`]),
        "follows.id",
        page,
    );

/** The ids of the accounts on one of an account's lists, from `offset`, oldest first. */
export const followIdsFrom = async (
    ctx: Context,
    list: FollowList,
    accountId: string,
    offset: number,
    limit: number,
): Promise<string[]> =>
    (await listed(ctx, list, accountId)
        .select(`${lists[list].listed} as account_id`)
        .orderBy("id")
        .offset(offset)
        .limit(limit)
        .execute())
        .map((row) => row.account_id);

/**
 * The ids of up to `limit` accounts that have requested to follow `accountId`, oldest first, other
 * than silenced ones, whose requests Mastodon leaves waiting when an account is unlocked.
 */
export const unsilencedRequestIds = async (
    ctx: Context,
    accountId: string,
    limit: number,
): Promise<string[]> =>
    (await listed(ctx, "requests", accountId)
        .innerJoin("accounts", "accounts.id", "follows.follower_id")
        .select("follows.follower_id")
        .where("accounts.silenced_at", "is", null)
        .orderBy("follows.id")
        .limit(limit)
        .execute())
        .map((row) => row.follower_id);

/** Every account on one of an account's lists. */
export const everyListedQuery = (
    ctx: Context,
    list: FollowList,
    accountId: string,
): AccountIdQuery => listed(ctx, list, accountId).select(`${lists[list].listed} as account_id`);

/** Whether an account has anyone on one of its lists. */
export const anyListed = async (
    ctx: Context,
    list: FollowList,
    accountId: string,
): Promise<boolean> =>
    await listed(ctx, list, accountId).select("id").limit(1).executeTakeFirst() !== undefined;

/**
 * The followers of `accountId` who are notified when it posts. Only local users can ask to be, so
 * they are all local.
 */
export const notifiedFollowerIds = async (ctx: Context, accountId: string): Promise<string[]> =>
    (await listed(ctx, "followers", accountId).select("follower_id")
        .where("notify", "=", true)
        .execute())
        .map((row) => row.follower_id);

/**
 * The remote instances an account's followers are on, other than suspended ones and `skipped`. An
 * account can have more followers than a query can name, so this joins their accounts rather than
 * listing them.
 */
export const followerInstanceIds = async (
    ctx: Context,
    accountId: string,
    skipped?: AccountIdQuery,
): Promise<string[]> =>
    (await listed(ctx, "followers", accountId)
        .innerJoin("accounts", "accounts.id", "follows.follower_id")
        .where("accounts.suspended_at", "is", null)
        .$call((query) =>
            skipped === undefined ? query : query.where("follows.follower_id", "not in", skipped)
        )
        .select("accounts.instance_id")
        .distinct()
        .execute())
        // Local accounts have no instance.
        .flatMap((row) => row.instance_id ?? []);

/**
 * The remote instances of the accounts `accountId` follows, and was accepted by, other than
 * suspended ones.
 */
export const followedInstanceIds = async (ctx: Context, accountId: string): Promise<string[]> =>
    (await listed(ctx, "following", accountId)
        .innerJoin("accounts", "accounts.id", "follows.followee_id")
        .where("accounts.suspended_at", "is", null)
        .select("accounts.instance_id")
        .distinct()
        .execute())
        // Local accounts have no instance.
        .flatMap((row) => row.instance_id ?? []);

/**
 * Whether any of an account's followers, other than suspended ones and `skipped`, is on the
 * instance `instanceId`, joining their accounts as {@link followerInstanceIds} does, but stopping
 * at the first.
 */
export const anyFollowerOn = async (
    ctx: Context,
    accountId: string,
    instanceId: string,
    skipped: AccountIdQuery,
): Promise<boolean> =>
    await listed(ctx, "followers", accountId)
        .innerJoin("accounts", "accounts.id", "follows.follower_id")
        .where("accounts.instance_id", "=", instanceId)
        .where("accounts.suspended_at", "is", null)
        .where("follows.follower_id", "not in", skipped)
        .select("follows.id")
        .limit(1)
        .executeTakeFirst() !== undefined;

/**
 * The accounts `accountId` follows, for another module to page through what they wrote. Someone
 * can follow more accounts than a query can name, and a page sorted across them all can't be read
 * in batches.
 */
export const followedIdsQuery = (
    ctx: Context,
    accountId: string,
): AccountIdQuery => listed(ctx, "following", accountId).select("followee_id as account_id");

/** The accounts that follow an account, and were accepted. */
export const followerIdsQuery = (ctx: Context, accountId: string): AccountIdQuery =>
    listed(ctx, "followers", accountId).select("follower_id as account_id");

/** The accounts an account follows and sees the boosts of. */
export const sharingIdsQuery = (ctx: Context, accountId: string): AccountIdQuery =>
    listed(ctx, "following", accountId).where("show_reblogs", "=", true)
        .select("followee_id as account_id");

/**
 * The accounts `viewerId` follows that follow any of `accountIds`, oldest follow first, each with
 * the account it follows. Those that hide whom they follow are left out, as on Mastodon.
 */
export const familiarFollows = async (
    ctx: Context,
    viewerId: string,
    accountIds: readonly string[],
): Promise<{ follower_id: string; followee_id: string }[]> => {
    const rows = [];

    for (const batch of batchesOf(accountIds)) {
        rows.push(
            ...await ctx.db.selectFrom("follows as theirs")
                .innerJoin("follows as mine", "mine.followee_id", "theirs.follower_id")
                // Reads `accounts`, the accounts module's, to be one query.
                .innerJoin("accounts", "accounts.id", "theirs.follower_id")
                .select(["theirs.follower_id", "theirs.followee_id"])
                .where("mine.follower_id", "=", viewerId)
                .where("mine.accepted", "=", true)
                .where("theirs.followee_id", "in", batch)
                .where("theirs.accepted", "=", true)
                .where("accounts.hide_collections", "=", false)
                .orderBy("theirs.id")
                .execute(),
        );
    }

    return rows;
};

/** How many accounts are on one of an account's lists. */
export const countFollows = async (
    ctx: Context,
    list: FollowList,
    accountId: string,
): Promise<number> =>
    readCount(await listed(ctx, list, accountId).select(countAll).executeTakeFirstOrThrow());

/** The account `id`, as a target to check blocks against; reads accounts to save a query. */
export const accountTargetQuery = (ctx: Context, id: string): AccountIdQuery =>
    ctx.db.selectFrom("accounts").select("id as account_id").where("id", "=", id);
