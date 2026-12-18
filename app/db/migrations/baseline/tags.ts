import { type Kysely, sql } from "kysely";
import { columnTypes, usesSqlite } from "../../columns.ts";

export const tagsTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("tags")
        .addColumn("name", "text", (column) => column.primaryKey())
        .addColumn("display_name", "text", (column) => column.notNull())
        .addColumn("trendable", "boolean")
        .execute();
    // As `note_tags_by_name`.
    if (!usesSqlite(db)) {
        await sql`CREATE INDEX tags_by_name ON tags (name text_pattern_ops)`.execute(db);
    }

    await db.schema.createTable("featured_tags")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("tag", "text", (column) => column.notNull().references("tags.name"))
        .addColumn("name", "text", (column) => column.notNull())
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .execute();
    await db.schema.createIndex("featured_tags_by_pair").on("featured_tags")
        .unique()
        .columns(["account_id", "tag"])
        .execute();

    await db.schema.createTable("tag_follows")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("tag", "text", (column) => column.notNull().references("tags.name"))
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .execute();
    await db.schema.createIndex("tag_follows_by_pair").on("tag_follows")
        .unique()
        .columns(["account_id", "tag"])
        .execute();
    await db.schema.createIndex("tag_follows_by_tag").on("tag_follows")
        .columns(["tag", "account_id"])
        .execute();
};
