import type { Kysely } from "kysely";
import { columnTypes } from "../../columns.ts";

export const instancesTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("instances")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn("domain", "text", (column) => column.notNull().unique())
        .addColumn("protocol", "text", (column) => column.notNull())
        .addColumn("public_key", "text")
        .addColumn("key_fetched_at", types.timestamp)
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addColumn("failures", "integer", (column) => column.notNull().defaultTo(0))
        .addColumn("parked_until", types.timestamp)
        .addColumn("takes_messages", "boolean", (column) => column.notNull().defaultTo(false))
        .addColumn("unreachable_since", types.timestamp)
        .addColumn("metadata_failed_at", types.timestamp)
        .execute();

    await db.schema.createTable("instance_keys")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn("public_key", "text", (column) => column.notNull())
        .addColumn("private_key", "text", (column) => column.notNull())
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .execute();
};
