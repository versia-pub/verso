import type { Kysely } from "kysely";
import { columnTypes } from "../../columns.ts";

export const trendsTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("trending_tags")
        .addColumn(
            "name",
            "text",
            (column) => column.primaryKey().references("tags.name").onDelete("cascade"),
        )
        .addColumn("score", "double precision", (column) => column.notNull())
        .addColumn("max_score", "double precision", (column) => column.notNull())
        .addColumn("max_score_at", types.timestamp, (column) => column.notNull())
        .execute();
    await db.schema.createIndex("trending_tags_by_score").on("trending_tags")
        .column("score")
        .execute();

    await db.schema.createTable("trending_statuses")
        .addColumn(
            "note_id",
            "text",
            (column) => column.primaryKey().references("notes.id").onDelete("cascade"),
        )
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("score", "double precision", (column) => column.notNull())
        .execute();
    await db.schema.createIndex("trending_statuses_by_account").on("trending_statuses")
        .column("account_id")
        .execute();
    await db.schema.createIndex("trending_statuses_by_score").on("trending_statuses")
        .column("score")
        .execute();

    await db.schema.createTable("preview_card_providers")
        .addColumn("domain", "text", (column) => column.primaryKey())
        .addColumn("trendable", "boolean", (column) => column.notNull())
        .execute();

    await db.schema.createTable("trending_links")
        .addColumn(
            "card_id",
            "text",
            (column) => column.primaryKey().references("preview_cards.id").onDelete("cascade"),
        )
        .addColumn("score", "double precision", (column) => column.notNull())
        .addColumn("max_score", "double precision", (column) => column.notNull())
        .addColumn("max_score_at", types.timestamp, (column) => column.notNull())
        .execute();
    await db.schema.createIndex("trending_links_by_score").on("trending_links")
        .column("score")
        .execute();
};
