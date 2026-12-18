import type { Context } from "../kernel/context.ts";

/** When the replies of the status `noteId` were last fetched, if they were. */
export const findFetchedAt = async (ctx: Context, noteId: string): Promise<Date | undefined> => {
    const row = await ctx.db.selectFrom("reply_backfills").select("fetched_at")
        .where("note_id", "=", noteId)
        .executeTakeFirst();

    return row?.fetched_at;
};

/** Records that the replies of the status `noteId` were fetched at `fetchedAt`. */
export const upsertFetchedAt = async (
    ctx: Context,
    noteId: string,
    fetchedAt: Date,
): Promise<void> => {
    await ctx.db.insertInto("reply_backfills")
        .values({ note_id: noteId, fetched_at: fetchedAt })
        .onConflict((conflict) => conflict.column("note_id").doUpdateSet({ fetched_at: fetchedAt }))
        .execute();
};
