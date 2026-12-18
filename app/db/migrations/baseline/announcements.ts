import { type Kysely, sql } from "kysely";
import { columnTypes } from "../../columns.ts";

export const announcementsTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("announcements")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn("text", "text", (column) => column.notNull())
        .addColumn("content_html", "text", (column) => column.notNull())
        .addColumn("account_ids", types.json, (column) => column.notNull())
        .addColumn("note_ids", types.json, (column) => column.notNull())
        .addColumn("starts_at", types.timestamp)
        .addColumn("ends_at", types.timestamp)
        .addColumn("all_day", "boolean", (column) => column.notNull())
        .addColumn("scheduled_at", types.timestamp)
        .addColumn("published_at", types.timestamp)
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addColumn("updated_at", types.timestamp, (column) => column.notNull())
        .execute();

    await db.schema.createTable("announcement_dismissals")
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn(
            "announcement_id",
            "text",
            (column) => column.notNull().references("announcements.id").onDelete("cascade"),
        )
        .addPrimaryKeyConstraint("announcement_dismissals_pkey", ["account_id", "announcement_id"])
        .execute();
    await db.schema.createIndex("announcement_dismissals_by_announcement").on(
        "announcement_dismissals",
    )
        .column("announcement_id")
        .execute();

    await db.schema.createTable("announcement_reactions")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn(
            "announcement_id",
            "text",
            (column) => column.notNull().references("announcements.id").onDelete("cascade"),
        )
        .addColumn("text", "text")
        .addColumn(
            "emoji_id",
            "text",
            (column) => column.references("emojis.id").onDelete("cascade"),
        )
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addCheckConstraint(
            "announcement_reactions_one_emoji",
            sql`(text is null) <> (emoji_id is null)`,
        )
        .execute();
    await db.schema.createIndex("announcement_reactions_by_account").on("announcement_reactions")
        .column("account_id")
        .execute();
    await db.schema.createIndex("announcement_reactions_by_announcement").on(
        "announcement_reactions",
    )
        .column("announcement_id")
        .execute();
    await db.schema.createIndex("announcement_reactions_by_emoji").on("announcement_reactions")
        .unique()
        .columns(["announcement_id", "account_id", "emoji_id"])
        .where(sql<boolean>`text is null`)
        .execute();
    await db.schema.createIndex("announcement_reactions_by_emoji_id").on("announcement_reactions")
        .column("emoji_id")
        .execute();
    await db.schema.createIndex("announcement_reactions_by_text").on("announcement_reactions")
        .unique()
        .columns(["announcement_id", "account_id", "text"])
        .where(sql<boolean>`emoji_id is null`)
        .execute();
};
