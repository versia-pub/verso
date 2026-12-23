import type { Kysely } from "kysely";
import type { Migration } from "kysely/migration";

/** Drops what trending links were worked out from and decided with. */
export const removeTrendingLinks: Migration = {
    up: async (db: Kysely<unknown>) => {
        await db.schema.dropTable("trending_links").execute();
        await db.schema.dropTable("preview_card_providers").execute();

        // SQLite drops one column in each statement.
        await db.schema.alterTable("preview_cards").dropColumn("trendable").execute();
        await db.schema.alterTable("preview_cards").dropColumn("link_type").execute();
    },
};
