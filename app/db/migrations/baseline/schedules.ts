import type { Kysely } from "kysely";
import { columnTypes } from "../../columns.ts";

export const schedulesTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("scheduled_notes")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("scheduled_at", types.timestamp, (column) => column.notNull())
        .addColumn("params", types.json, (column) => column.notNull())
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .execute();
    await db.schema.createIndex("scheduled_notes_by_account").on("scheduled_notes")
        .columns(["account_id", "scheduled_at"])
        .execute();
    await db.schema.createIndex("scheduled_notes_due").on("scheduled_notes")
        .column("scheduled_at")
        .execute();
};
