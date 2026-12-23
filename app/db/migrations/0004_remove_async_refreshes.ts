import type { Kysely } from "kysely";
import type { Migration } from "kysely/migration";

/** Drops the table of fetches clients could follow. */
export const removeAsyncRefreshes: Migration = {
    up: async (db: Kysely<unknown>) => {
        await db.schema.dropTable("async_refreshes").execute();
    },
};
