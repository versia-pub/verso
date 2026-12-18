import { type Kysely, sql } from "kysely";
import { columnTypes } from "../../columns.ts";

export const emojisTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("emojis")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "instance_id",
            "text",
            (column) => column.references("instances.id").onDelete("cascade"),
        )
        .addColumn("shortcode", "text", (column) => column.notNull())
        .addColumn("media_id", "text", (column) => column.notNull().references("media.id"))
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addColumn(
            "account_id",
            "text",
            (column) => column.references("accounts.id").onDelete("cascade"),
        )
        .addColumn("category", "text")
        .execute();
    await db.schema.createIndex("emojis_by_media").on("emojis")
        .column("media_id")
        .execute();
    await db.schema.createIndex("emojis_by_shortcode").on("emojis")
        .unique()
        .columns(["instance_id", "shortcode"])
        .execute();
    await db.schema.createIndex("global_emojis_by_shortcode").on("emojis")
        .unique()
        .column("shortcode")
        .where(sql<boolean>`instance_id is null and account_id is null`)
        .execute();
    await db.schema.createIndex("own_emojis_by_shortcode").on("emojis")
        .unique()
        .columns(["account_id", "shortcode"])
        .where(sql<boolean>`account_id is not null`)
        .execute();

    await db.schema.createTable("note_emojis")
        .addColumn(
            "note_id",
            "text",
            (column) => column.notNull().references("notes.id").onDelete("cascade"),
        )
        .addColumn(
            "emoji_id",
            "text",
            (column) => column.notNull().references("emojis.id").onDelete("cascade"),
        )
        .addPrimaryKeyConstraint("note_emojis_pkey", ["note_id", "emoji_id"])
        .execute();
    await db.schema.createIndex("note_emojis_by_emoji").on("note_emojis")
        .column("emoji_id")
        .execute();

    await db.schema.createTable("account_emojis")
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn(
            "emoji_id",
            "text",
            (column) => column.notNull().references("emojis.id").onDelete("cascade"),
        )
        .addPrimaryKeyConstraint("account_emojis_pkey", ["account_id", "emoji_id"])
        .execute();
    await db.schema.createIndex("account_emojis_by_emoji").on("account_emojis")
        .column("emoji_id")
        .execute();
};
