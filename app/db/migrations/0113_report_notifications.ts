import type { Kysely } from "kysely";
import type { Migration } from "kysely/migration";

/** Notifications of reports, for moderators: each links its report and goes with it. */
export const reportNotifications: Migration = {
    up: async (db: Kysely<unknown>) => {
        await db.schema.alterTable("notifications")
            .addColumn(
                "report_id",
                "text",
                (column) => column.references("reports.id").onDelete("cascade"),
            )
            .execute();

        // For deleting them with their report.
        await db.schema.createIndex("notifications_by_report_id").on("notifications")
            .column("report_id")
            .execute();
    },
};
