import { blockerIdsQuery } from "../graph/block_queries.ts";
import { notExcluded } from "../graph/excluded_queries.ts";
import { hiddenFrom } from "../graph/hidden.ts";
import type { Context } from "../kernel/context.ts";

/** Which page of the directory to list, and in what order. */
export type DirectoryPage = {
    /** Who is looking, if anyone is signed in. */
    readonly viewerId: string | null;
    /** `active` lists those who posted most recently first, and `new` the newest accounts. */
    readonly order: "active" | "new";
    readonly limit: number;
    readonly offset: number;
};

/**
 * The ids of the local discoverable accounts on `page`, but not those suspended, silenced or moved.
 * A viewer doesn't see the accounts they block or mute, or those that block them.
 */
export const directoryIds = async (ctx: Context, page: DirectoryPage): Promise<string[]> => {
    let query = ctx.db.selectFrom("accounts")
        .select("accounts.id")
        .where("accounts.instance_id", "is", null)
        .where("accounts.discoverable", "=", true)
        .where("accounts.suspended_at", "is", null)
        .where("accounts.silenced_at", "is", null)
        .where("accounts.moved_to_account_id", "is", null);

    if (page.viewerId !== null) {
        query = query
            .where(notExcluded(hiddenFrom(ctx, page.viewerId), "accounts.id"))
            .where("accounts.id", "not in", blockerIdsQuery(ctx, page.viewerId));
    }

    if (page.order === "active") {
        query = query.orderBy("accounts.last_status_at", (order) => order.desc().nullsLast());
    }

    const rows = await query
        .orderBy("accounts.created_at", "desc")
        .orderBy("accounts.id", "desc")
        .limit(page.limit)
        .offset(page.offset)
        .execute();

    return rows.map((row) => row.id);
};
