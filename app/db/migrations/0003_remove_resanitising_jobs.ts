import type { Kysely } from "kysely";
import type { Migration } from "kysely/migration";

/** Deletes the jobs of two queues no worker runs, which sanitised stored remote HTML again. */
export const removeResanitisingJobs: Migration = {
    up: async (db: Kysely<{ jobs: { queue: string } }>) => {
        await db.deleteFrom("jobs")
            .where("queue", "in", ["html-resanitise-start", "html-resanitise"])
            .execute();
    },
};
