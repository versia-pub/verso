import { type Kysely, sql } from "kysely";
import { columnTypes } from "../../columns.ts";

export const mediaTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("media")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn("instance_id", "text", (column) => column.references("instances.id"))
        .addColumn("url", "text")
        .addColumn("media_type", "text", (column) => column.notNull())
        .addColumn("size", "integer")
        .addColumn("sha256", "text")
        .addColumn("width", "integer")
        .addColumn("height", "integer")
        .addColumn("thumbhash", "text")
        .addColumn("description", "text")
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addColumn(
            "account_id",
            "text",
            (column) => column.references("accounts.id").onDelete("cascade"),
        )
        .addColumn("upload_sha256", "text")
        .addColumn("processed_at", types.timestamp)
        .addColumn("preview_sha256", "text")
        .addColumn("preview_width", "integer")
        .addColumn("preview_height", "integer")
        .addColumn("blurhash", "text")
        .addColumn("focus_x", "real")
        .addColumn("focus_y", "real")
        .addColumn("fit_width", "integer")
        .addColumn("fit_height", "integer")
        .addColumn("remote_sha256", "text")
        .addColumn("cached_type", "text")
        .addColumn("still", "boolean", (column) => column.notNull().defaultTo(false))
        .execute();
    await db.schema.createIndex("media_by_account_id").on("media")
        .column("account_id")
        .execute();
    await db.schema.createIndex("media_by_instance_id").on("media")
        .column("instance_id")
        .execute();
    await db.schema.createIndex("media_by_preview_sha256").on("media")
        .column("preview_sha256")
        .execute();
    await db.schema.createIndex("media_by_sha256").on("media")
        .column("sha256")
        .execute();
    await db.schema.createIndex("media_by_upload_sha256").on("media")
        .column("upload_sha256")
        .execute();
    await db.schema.createIndex("media_remote_by_cache").on("media")
        .column("processed_at")
        .where(sql<boolean>`instance_id is not null`)
        .execute();
    await db.schema.createIndex("media_uploads_by_created_at").on("media")
        .columns(["created_at", "id"])
        .where(sql<boolean>`"account_id" is not null`)
        .execute();

    await db.schema.createTable("note_media")
        .addColumn(
            "note_id",
            "text",
            (column) => column.notNull().references("notes.id").onDelete("cascade"),
        )
        .addColumn("media_id", "text", (column) => column.notNull().references("media.id"))
        .addColumn("position", "integer", (column) => column.notNull())
        .addPrimaryKeyConstraint("note_media_pkey", ["note_id", "position"])
        .execute();
    await db.schema.createIndex("note_media_by_media").on("note_media")
        .unique()
        .column("media_id")
        .execute();

    await db.schema.createTable("scheduled_note_media")
        .addColumn(
            "scheduled_note_id",
            "text",
            (column) => column.notNull().references("scheduled_notes.id").onDelete("cascade"),
        )
        .addColumn("media_id", "text", (column) => column.notNull().references("media.id"))
        .addColumn("position", "integer", (column) => column.notNull())
        .addPrimaryKeyConstraint("scheduled_note_media_pkey", ["scheduled_note_id", "position"])
        .execute();
    await db.schema.createIndex("scheduled_note_media_by_media").on("scheduled_note_media")
        .unique()
        .column("media_id")
        .execute();
};
