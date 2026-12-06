import type { Kysely } from "kysely";
import type { Migration } from "kysely/migration";
import { columnTypes } from "../columns.ts";

/**
 * Remembers the `Idempotency-Key` of a status posted for an hour, with the status or scheduled
 * status it made. The targets aren't foreign keys, so a repeat can tell they are gone.
 */
export const idempotencyKeys: Migration = {
    up: async (db: Kysely<unknown>) => {
        const types = columnTypes(db);

        await db.schema.createTable("idempotency_keys")
            .addColumn(
                "account_id",
                "text",
                (column) => column.notNull().references("accounts.id").onDelete("cascade"),
            )
            .addColumn("key", "text", (column) => column.notNull())
            .addColumn("note_id", "text")
            .addColumn("scheduled_note_id", "text")
            .addColumn("created_at", types.timestamp, (column) => column.notNull())
            .addPrimaryKeyConstraint("idempotency_keys_pkey", ["account_id", "key"])
            .execute();

        // For deleting keys that have expired.
        await db.schema.createIndex("idempotency_keys_by_created_at").on("idempotency_keys")
            .column("created_at")
            .execute();
    },
};
