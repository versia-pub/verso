import type { ExpressionBuilder, ExpressionWrapper, SqlBool } from "kysely";
import type { Database } from "../tables.ts";
import type { Context } from "../kernel/context.ts";
import type { MediaRow } from "./media_queries.ts";

/** Whether a status has media attached, for status queries. */
export const hasAttachments = (
    eb: ExpressionBuilder<Database, "notes">,
): ExpressionWrapper<Database, "notes", SqlBool> =>
    eb.exists(
        eb.selectFrom("note_media").select("note_media.note_id")
            .whereRef("note_media.note_id", "=", "notes.id"),
    );

/** Whether a status has an image, video or audio attachment, as `kind` says. */
export const hasAttachmentOf = (
    eb: ExpressionBuilder<Database, "notes">,
    kind: "image" | "video" | "audio",
): ExpressionWrapper<Database, "notes", SqlBool> =>
    eb.exists(
        eb.selectFrom("note_media").innerJoin("media", "media.id", "note_media.media_id")
            .select("note_media.note_id")
            .whereRef("note_media.note_id", "=", "notes.id")
            .where("media.media_type", "like", `${kind}/%`),
    );

/**
 * The ids in `ids` that are uploads by `accountId`, not attached to a status nor reserved for a
 * scheduled one. Images scaled down to fit a box, like avatars, are left out because they aren't
 * attachments.
 */
export const unattachedUploads = async (
    ctx: Context,
    accountId: string,
    ids: readonly string[],
): Promise<MediaRow[]> => {
    if (ids.length === 0) return [];

    return await ctx.db.selectFrom("media").selectAll()
        .where("id", "in", ids)
        .where("account_id", "=", accountId)
        .where("fit_width", "is", null)
        .where((eb) =>
            eb.not(eb.or([
                eb.exists(
                    eb.selectFrom("note_media").select("media_id")
                        .whereRef("note_media.media_id", "=", "media.id"),
                ),
                eb.exists(
                    eb.selectFrom("scheduled_note_media").select("media_id")
                        .whereRef("scheduled_note_media.media_id", "=", "media.id"),
                ),
            ]))
        )
        .execute();
};

/** Attaches the media `mediaIds` to the status `noteId`, in that order. */
export const insertAttachments = async (
    ctx: Context,
    noteId: string,
    mediaIds: readonly string[],
): Promise<void> => {
    if (mediaIds.length === 0) return;

    await ctx.db.insertInto("note_media")
        .values(mediaIds.map((media_id, position) => ({ note_id: noteId, media_id, position })))
        .execute();
};

/** The statuses the media `mediaId` is attached to. */
export const notesWith = async (ctx: Context, mediaId: string): Promise<string[]> =>
    (await ctx.db.selectFrom("note_media").select("note_id").where("media_id", "=", mediaId)
        .execute()).map((row) => row.note_id);

/** Reserves the media `mediaIds` for the scheduled status `scheduledId`, in that order. */
export const insertReservations = async (
    ctx: Context,
    scheduledId: string,
    mediaIds: readonly string[],
): Promise<void> => {
    if (mediaIds.length === 0) return;

    await ctx.db.insertInto("scheduled_note_media")
        .values(mediaIds.map((media_id, position) => ({
            scheduled_note_id: scheduledId,
            media_id,
            position,
        })))
        .execute();
};

/** The media reserved for each of `scheduledIds`, in order, grouped by scheduled status. */
export const reservationsOf = async (
    ctx: Context,
    scheduledIds: readonly string[],
): Promise<Map<string, MediaRow[]>> => {
    const reserved = new Map<string, MediaRow[]>();
    if (scheduledIds.length === 0) return reserved;

    const rows = await ctx.db.selectFrom("scheduled_note_media")
        .innerJoin("media", "media.id", "scheduled_note_media.media_id")
        .selectAll("media")
        .select("scheduled_note_media.scheduled_note_id")
        .where("scheduled_note_media.scheduled_note_id", "in", scheduledIds)
        .orderBy("scheduled_note_media.position")
        .execute();

    for (const { scheduled_note_id, ...row } of rows) {
        reserved.set(scheduled_note_id, [...reserved.get(scheduled_note_id) ?? [], row]);
    }

    return reserved;
};

/** Detaches all media from the status `noteId`. */
export const deleteAttachments = async (ctx: Context, noteId: string): Promise<void> => {
    await ctx.db.deleteFrom("note_media").where("note_id", "=", noteId).execute();
};

/**
 * Restarts the age of the uploads attached to the status `noteId`, so that those it lets go of are
 * kept as long as new ones.
 */
export const renewUploads = async (ctx: Context, noteId: string): Promise<void> => {
    await ctx.db.updateTable("media")
        .set({ created_at: ctx.clock.now() })
        .where("instance_id", "is", null)
        .where(
            "id",
            "in",
            (eb) => eb.selectFrom("note_media").select("media_id").where("note_id", "=", noteId),
        )
        .execute();
};

/** The media rows that exist for `ids`, in no particular order. */
export const findMediaRows = async (ctx: Context, ids: readonly string[]): Promise<MediaRow[]> =>
    ids.length === 0 ? [] : await ctx.db.selectFrom("media").selectAll().where("id", "in", ids)
        .execute();

/** The media attached to each of `noteIds`, in order, grouped by status. */
export const attachmentsOf = async (
    ctx: Pick<Context, "db">,
    noteIds: readonly string[],
): Promise<Map<string, MediaRow[]>> => {
    const attachments = new Map<string, MediaRow[]>();
    if (noteIds.length === 0) return attachments;

    const rows = await ctx.db.selectFrom("note_media")
        .innerJoin("media", "media.id", "note_media.media_id")
        .selectAll("media")
        .select("note_media.note_id")
        .where("note_media.note_id", "in", noteIds)
        .orderBy("note_media.position")
        .execute();

    for (const { note_id, ...row } of rows) {
        attachments.set(note_id, [...attachments.get(note_id) ?? [], row]);
    }

    return attachments;
};
