import type { Kysely } from "kysely";
import { columnTypes } from "../../columns.ts";

export const reportsTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("reports")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "account_id",
            "text",
            (column) => column.references("accounts.id").onDelete("set null"),
        )
        .addColumn(
            "target_account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("category", "text", (column) => column.notNull())
        .addColumn("comment", "text", (column) => column.notNull())
        .addColumn("note_ids", types.json, (column) => column.notNull())
        .addColumn("rule_ids", types.json)
        .addColumn("forwarded", "boolean", (column) => column.notNull())
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addColumn("resolved_at", types.timestamp)
        .addColumn(
            "instance_id",
            "text",
            (column) => column.references("instances.id").onDelete("set null"),
        )
        .addColumn("digest", "text")
        .addColumn(
            "resolved_by_account_id",
            "text",
            (column) => column.references("accounts.id").onDelete("set null"),
        )
        .addColumn("updated_at", types.timestamp)
        .execute();
    await db.schema.createIndex("reports_by_account").on("reports")
        .column("account_id")
        .execute();
    await db.schema.createIndex("reports_by_target").on("reports")
        .column("target_account_id")
        .execute();
    await db.schema.createIndex("reports_received").on("reports")
        .unique()
        .columns(["instance_id", "digest", "target_account_id"])
        .execute();
};
