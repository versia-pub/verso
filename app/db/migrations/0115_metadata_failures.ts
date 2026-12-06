import type { Kysely } from "kysely";
import type { Migration } from "kysely/migration";
import { columnTypes } from "../columns.ts";

/** Remembers when an instance's metadata last failed to fetch, so the refresh doesn't retry hourly. */
export const metadataFailures: Migration = {
    up: async (db: Kysely<unknown>) => {
        await db.schema.alterTable("instances")
            .addColumn("metadata_failed_at", columnTypes(db).timestamp)
            .execute();
    },
};
