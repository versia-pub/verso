import type { Kysely } from "kysely";
import { columnTypes } from "../../columns.ts";

export const suggestionsTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("suggestion_dismissals")
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn(
            "target_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addPrimaryKeyConstraint("suggestion_dismissals_pkey", ["account_id", "target_id"])
        .execute();
    await db.schema.createIndex("suggestion_dismissals_by_target").on("suggestion_dismissals")
        .column("target_id")
        .execute();
};
