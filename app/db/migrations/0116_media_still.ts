import type { Kysely } from "kysely";
import type { Migration } from "kysely/migration";

/** Whether an image is kept as its first frame only, like an avatar mask, which isn't animated. */
export const mediaStill: Migration = {
    up: async (db: Kysely<unknown>) => {
        await db.schema.alterTable("media")
            .addColumn("still", "boolean", (column) => column.notNull().defaultTo(false))
            .execute();
    },
};
