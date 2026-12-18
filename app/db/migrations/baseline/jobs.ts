import { type Kysely, sql } from "kysely";
import { columnTypes } from "../../columns.ts";

export const jobsTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("jobs")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn("queue", "text", (column) => column.notNull())
        .addColumn("payload", types.json, (column) => column.notNull())
        .addColumn("run_at", types.timestamp, (column) => column.notNull())
        .addColumn("attempts", "integer", (column) => column.notNull())
        .addColumn("max_attempts", "integer", (column) => column.notNull())
        .addColumn("lease_owner", "text")
        .addColumn("lease_expires_at", types.timestamp)
        .addColumn("dedupe_key", "text", (column) => column.unique())
        .addColumn("last_error", "text")
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addColumn("keep_until", types.timestamp)
        .addColumn("finished_at", types.timestamp)
        .addColumn("group_key", "text")
        .execute();
    await db.schema.createIndex("jobs_by_group").on("jobs")
        .columns(["queue", "group_key"])
        .execute();
    await db.schema.createIndex("jobs_by_keep_until").on("jobs")
        .column("keep_until")
        .execute();
    await db.schema.createIndex("jobs_claimable").on("jobs")
        .columns(["queue", "run_at", "id"])
        .where(sql<boolean>`finished_at is null and attempts < max_attempts`)
        .execute();
    await db.schema.createIndex("jobs_dead").on("jobs")
        .column("run_at")
        .where(sql<boolean>`finished_at is null and attempts >= max_attempts`)
        .execute();

    await db.schema.createTable("job_pauses")
        .addColumn("queue", "text", (column) => column.notNull())
        .addColumn("group_key", "text", (column) => column.notNull())
        .addColumn("until", types.timestamp, (column) => column.notNull())
        .addPrimaryKeyConstraint("job_pauses_pkey", ["queue", "group_key"])
        .execute();
};
