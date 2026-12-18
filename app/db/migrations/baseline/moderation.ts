import type { Kysely } from "kysely";
import { columnTypes } from "../../columns.ts";

export const moderationTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("domain_blocks")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn("domain", "text", (column) => column.notNull().unique())
        .addColumn("reason", "text", (column) => column.notNull())
        .addColumn("private_comment", "text")
        .addColumn("obfuscate", "boolean", (column) => column.notNull().defaultTo(false))
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .execute();
};
