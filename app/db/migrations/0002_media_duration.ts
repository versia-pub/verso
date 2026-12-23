import type { Kysely } from "kysely";
import type { Migration } from "kysely/migration";

/** Adds how long video and audio media are, in seconds. */
export const mediaDuration: Migration = {
    up: async (db: Kysely<unknown>) => {
        await db.schema.alterTable("media").addColumn("duration", "real").execute();
    },
};
