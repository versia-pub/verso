import type { Kysely } from "kysely";
import type { Migration } from "kysely/migration";

/** Deletes the jobs of four queues no worker runs, which started the daily pruning passes. */
export const removePruneStartJobs: Migration = {
    up: async (db: Kysely<{ jobs: { queue: string } }>) => {
        await db.deleteFrom("jobs")
            .where("queue", "in", [
                "remote-statuses-prune-start",
                "remote-accounts-prune-start",
                "preview-cards-prune-start",
                "remote-media-prune-start",
            ])
            .execute();
    },
};
