import { type Kysely, sql } from "kysely";
import { columnTypes } from "../../columns.ts";

export const interactionsTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("likes")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn(
            "note_id",
            "text",
            (column) => column.notNull().references("notes.id").onDelete("cascade"),
        )
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addColumn("kind", "text", (column) => column.notNull().defaultTo("like"))
        .addColumn(
            "instance_id",
            "text",
            (column) => column.references("instances.id").onDelete("cascade"),
        )
        .addColumn("remote_id", "text")
        .execute();
    await db.schema.createIndex("likes_by_account").on("likes")
        .columns(["account_id", "id"])
        .execute();
    await db.schema.createIndex("likes_by_note").on("likes")
        .columns(["note_id", "id"])
        .execute();
    await db.schema.createIndex("likes_by_pair").on("likes")
        .unique()
        .columns(["account_id", "note_id"])
        .execute();
    await db.schema.createIndex("likes_by_remote_id").on("likes")
        .unique()
        .columns(["instance_id", "remote_id"])
        .execute();

    await db.schema.createTable("reactions")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn(
            "note_id",
            "text",
            (column) => column.notNull().references("notes.id").onDelete("cascade"),
        )
        .addColumn("text", "text")
        .addColumn(
            "emoji_id",
            "text",
            (column) => column.references("emojis.id").onDelete("cascade"),
        )
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addColumn(
            "instance_id",
            "text",
            (column) => column.references("instances.id").onDelete("cascade"),
        )
        .addColumn("remote_id", "text")
        .addCheckConstraint("reactions_one_emoji", sql`(text is null) <> (emoji_id is null)`)
        .execute();
    await db.schema.createIndex("reactions_by_account").on("reactions")
        .columns(["account_id", "note_id"])
        .execute();
    await db.schema.createIndex("reactions_by_emoji").on("reactions")
        .unique()
        .columns(["note_id", "account_id", "emoji_id"])
        .where(sql<boolean>`text is null`)
        .execute();
    await db.schema.createIndex("reactions_by_emoji_id").on("reactions")
        .column("emoji_id")
        .execute();
    await db.schema.createIndex("reactions_by_note").on("reactions")
        .column("note_id")
        .execute();
    await db.schema.createIndex("reactions_by_remote_id").on("reactions")
        .unique()
        .columns(["instance_id", "remote_id"])
        .execute();
    await db.schema.createIndex("reactions_by_text").on("reactions")
        .unique()
        .columns(["note_id", "account_id", "text"])
        .where(sql<boolean>`emoji_id is null`)
        .execute();
};
