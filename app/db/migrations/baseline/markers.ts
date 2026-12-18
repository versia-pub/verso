import type { Kysely } from "kysely";
import { columnTypes } from "../../columns.ts";

export const markersTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("markers")
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("timeline", "text", (column) => column.notNull())
        .addColumn("last_read_id", "text", (column) => column.notNull())
        .addColumn("version", "integer", (column) => column.notNull())
        .addColumn("updated_at", types.timestamp, (column) => column.notNull())
        .addPrimaryKeyConstraint("markers_pkey", ["account_id", "timeline"])
        .execute();
};
