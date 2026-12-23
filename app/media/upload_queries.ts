import type { Insertable, Updateable } from "kysely";
import { locking } from "../db/locking.ts";
import type { Context } from "../kernel/context.ts";
import type { Fit } from "../kernel/images.ts";
import type { MediaRow } from "./media_queries.ts";
import type { MediaTable } from "./tables.ts";

/** What makes a picture the preview of media, with its placeholders. */
export type PreviewColumns = Pick<
    MediaRow,
    "preview_sha256" | "preview_width" | "preview_height" | "thumbhash" | "blurhash"
>;

/** What processing an upload sets: the file it is stored as, and its metadata. */
export type Processed = Pick<
    Updateable<MediaTable>,
    | "sha256"
    | "size"
    | "media_type"
    | "width"
    | "height"
    | "duration"
    | "thumbhash"
    | "blurhash"
    | "preview_sha256"
    | "preview_width"
    | "preview_height"
>;

export const insertUpload = async (ctx: Context, row: Insertable<MediaTable>): Promise<void> => {
    await ctx.db.insertInto("media").values(row).execute();
};

/**
 * A processed and stored upload of the same file as `uploadSha256`, scaled down to fit the same box
 * `fit` or to none, and as still as `still`, if there is one.
 */
export const processedUpload = (
    ctx: Context,
    uploadSha256: string,
    fit: Fit | undefined,
    still: boolean,
): Promise<MediaRow | undefined> =>
    ctx.db.selectFrom("media").selectAll()
        .where("upload_sha256", "=", uploadSha256)
        .where("processed_at", "is not", null)
        .where("sha256", "is not", null)
        .where("fit_width", fit ? "=" : "is", fit?.width ?? null)
        .where("fit_height", fit ? "=" : "is", fit?.height ?? null)
        .where("still", "=", still)
        .executeTakeFirst();

/** Marks the upload `id` as processed, unless it already is. Returns whether it changed. */
export const finishUpload = async (
    ctx: Context,
    id: string,
    processed: Processed,
): Promise<boolean> => {
    const { numUpdatedRows } = await ctx.db.updateTable("media")
        .set({ ...processed, processed_at: ctx.clock.now() })
        .where("id", "=", id)
        .where("processed_at", "is", null)
        .executeTakeFirst();

    return numUpdatedRows > 0n;
};

/** Sets the preview of the media `id`, unless it has one. Returns whether it changed. */
export const addPreview = async (
    ctx: Context,
    id: string,
    preview: PreviewColumns,
): Promise<boolean> => {
    const { numUpdatedRows } = await ctx.db.updateTable("media")
        .set(preview)
        .where("id", "=", id)
        .where("preview_sha256", "is", null)
        .executeTakeFirst();

    return numUpdatedRows > 0n;
};

/** What caching remote media sets: the file it is stored as, and what is known of it. */
export type CachedColumns = Pick<
    Updateable<MediaTable>,
    | "sha256"
    | "cached_type"
    | "size"
    | "width"
    | "height"
    | "duration"
    | "thumbhash"
    | "blurhash"
    | "preview_sha256"
    | "preview_width"
    | "preview_height"
>;

/**
 * Marks the remote media `id` as cached as `columns`, or as failed to cache if they don't give a
 * file, unless it already is, or its URL is no longer `url`. Returns whether it changed.
 */
export const finishCaching = async (
    ctx: Context,
    id: string,
    url: string,
    columns: CachedColumns,
): Promise<boolean> => {
    const { numUpdatedRows } = await ctx.db.updateTable("media")
        .set({ ...columns, processed_at: ctx.clock.now() })
        .where("id", "=", id)
        .where("url", "=", url)
        .where("processed_at", "is", null)
        .executeTakeFirst();

    return numUpdatedRows > 0n;
};

/**
 * Whether any media, local or cached remote, is stored under `key`, or has it as its preview, or an
 * upload of it is waiting to be processed.
 */
export const isFileUsed = async (ctx: Context, key: string): Promise<boolean> =>
    await ctx.db.selectFrom("media").select("id")
        .where((eb) =>
            eb.or([
                eb("sha256", "=", key),
                eb("preview_sha256", "=", key),
                eb.and([eb("upload_sha256", "=", key), eb("processed_at", "is", null)]),
            ])
        )
        .executeTakeFirst() !== undefined;

/** The upload `id`, if `accountId` uploaded it. */
export const findUpload = (
    ctx: Context,
    id: string,
    accountId: string,
): Promise<MediaRow | undefined> =>
    ctx.db.selectFrom("media").selectAll()
        .where("id", "=", id)
        .where("account_id", "=", accountId)
        .executeTakeFirst();

/** The preview of the media `id`, locking its row until the transaction ends. */
export const lockPreview = (
    ctx: Context,
    id: string,
): Promise<Pick<MediaRow, "preview_sha256"> | undefined> =>
    locking(ctx.db, ctx.db.selectFrom("media").select("preview_sha256").where("id", "=", id))
        .executeTakeFirst();

/** Updates the description or preview of the upload `id`, if `accountId` uploaded it. */
export const updateUpload = async (
    ctx: Context,
    id: string,
    accountId: string,
    changes:
        & Pick<Updateable<MediaTable>, "description" | "focus_x" | "focus_y">
        & Partial<PreviewColumns>,
): Promise<void> => {
    await ctx.db.updateTable("media")
        .set(changes)
        .where("id", "=", id)
        .where("account_id", "=", accountId)
        .execute();
};

/** Changes the description of the media `id`, whoever uploaded it. */
export const updateDescription = async (
    ctx: Context,
    id: string,
    description: string | null,
): Promise<void> => {
    await ctx.db.updateTable("media")
        .set({ description })
        .where("id", "=", id)
        .execute();
};

/**
 * Removes the media `ids`, which the caller has checked nothing uses, and returns their locations
 * and the keys of the files they stored.
 */
export const deleteMedia = async (
    ctx: Context,
    ids: readonly string[],
): Promise<Pick<MediaRow, "id" | "sha256" | "preview_sha256" | "upload_sha256">[]> => {
    if (ids.length === 0) return [];

    return await ctx.db.deleteFrom("media")
        .where("id", "in", ids)
        .returning(["id", "sha256", "preview_sha256", "upload_sha256"])
        .execute();
};

/**
 * Deletes the media of the local account `accountId`, returning the keys of the files it was stored
 * under, which may now be unused.
 */
export const deleteMediaOf = async (ctx: Context, accountId: string): Promise<string[]> => {
    const rows = await ctx.db.deleteFrom("media")
        .where("account_id", "=", accountId)
        .returning(["sha256", "preview_sha256", "upload_sha256"])
        .execute();

    return [
        ...new Set(rows.flatMap((row) => [row.sha256, row.preview_sha256, row.upload_sha256])),
    ].filter((key): key is string => key !== null);
};

/** What says which type a file is served as. */
export type ServedRow = Pick<
    MediaRow,
    "instance_id" | "media_type" | "cached_type" | "preview_sha256"
>;

/**
 * Media stored under `key` once processed, or cached, or having it as its preview, local or remote.
 */
export const findServedFile = (
    ctx: Context,
    key: string,
): Promise<ServedRow | undefined> =>
    ctx.db.selectFrom("media").select([
        "instance_id",
        "media_type",
        "cached_type",
        "preview_sha256",
    ])
        .where((eb) =>
            eb.or([
                eb.and([eb("sha256", "=", key), eb("processed_at", "is not", null)]),
                eb("preview_sha256", "=", key),
            ])
        )
        .executeTakeFirst();

/**
 * How far removal of unused media got: the last row it looked at, in the order it processes them.
 */
export type MediaCursor = Pick<MediaRow, "created_at" | "id">;

/** Removed media, with its location and the keys of the files it stored. */
export type RemovedMedia =
    & MediaCursor
    & Pick<MediaRow, "instance_id" | "sha256" | "preview_sha256" | "upload_sha256">;

/**
 * Removes up to `limit` media rows created before `before` that nothing uses, local or remote,
 * oldest first, starting after the row at `after`. Media is unused when no status has it attached,
 * no scheduled status has it reserved, and no account, custom emoji or preview card uses it.
 * Anything that starts using media must be added here. If a status gets attached to the media, or a
 * scheduled one reserves it, at the same moment, the removal fails instead, since media in use
 * can't be deleted.
 * It reads the `accounts` and `emojis` tables directly rather than going through their modules, so
 * that it is a single query.
 */
export const deleteUnusedMedia = (
    ctx: Context,
    before: Date,
    after: MediaCursor | undefined,
    limit: number,
): Promise<RemovedMedia[]> =>
    ctx.db.deleteFrom("media")
        .where("id", "in", (eb) => {
            let unused = eb.selectFrom("media as unused").select("unused.id")
                .where("unused.created_at", "<=", before);
            if (after) {
                unused = unused.where(
                    (eb) =>
                        eb(
                            eb.refTuple("unused.created_at", "unused.id"),
                            ">",
                            eb.tuple(after.created_at, after.id),
                        ),
                );
            }

            return unused
                .where((eb) =>
                    eb.not(eb.or([
                        eb.exists(
                            eb.selectFrom("note_media").select("note_media.media_id")
                                .whereRef("note_media.media_id", "=", "unused.id"),
                        ),
                        eb.exists(
                            eb.selectFrom("scheduled_note_media")
                                .select("scheduled_note_media.media_id")
                                .whereRef("scheduled_note_media.media_id", "=", "unused.id"),
                        ),
                        eb.exists(
                            eb.selectFrom("accounts").select("accounts.id").where((eb) =>
                                eb.or([
                                    eb("accounts.avatar_id", "=", eb.ref("unused.id")),
                                    eb("accounts.header_id", "=", eb.ref("unused.id")),
                                ])
                            ),
                        ),
                        eb.exists(
                            eb.selectFrom("account_decorations")
                                .select("account_decorations.media_id")
                                .whereRef("account_decorations.media_id", "=", "unused.id"),
                        ),
                        eb.exists(
                            eb.selectFrom("emojis").select("emojis.id")
                                .whereRef("emojis.media_id", "=", "unused.id"),
                        ),
                        eb.exists(
                            eb.selectFrom("preview_cards").select("preview_cards.id")
                                .whereRef("preview_cards.image_id", "=", "unused.id"),
                        ),
                    ]))
                )
                .orderBy("unused.created_at")
                .orderBy("unused.id")
                .limit(limit);
        })
        .returning(["created_at", "id", "instance_id", "sha256", "preview_sha256", "upload_sha256"])
        .execute();
