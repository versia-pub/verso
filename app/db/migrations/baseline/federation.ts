import type { Kysely } from "kysely";
import { columnTypes } from "../../columns.ts";

export const federationTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("delivery_bodies")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn("body", "text", (column) => column.notNull())
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addColumn("entity_id", "text")
        .addColumn("author_id", "text")
        .execute();
    await db.schema.createIndex("delivery_bodies_by_author").on("delivery_bodies")
        .column("author_id")
        .execute();
    await db.schema.createIndex("delivery_bodies_by_entity").on("delivery_bodies")
        .column("entity_id")
        .execute();
    await db.schema.createIndex("delivery_bodies_created_at").on("delivery_bodies")
        .column("created_at")
        .execute();

    await db.schema.createTable("deleted_entities")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn("type", "text", (column) => column.notNull())
        .addColumn("deleted_at", types.timestamp, (column) => column.notNull())
        .execute();
    await db.schema.createIndex("deleted_entities_by_deleted_at").on("deleted_entities")
        .column("deleted_at")
        .execute();
};
