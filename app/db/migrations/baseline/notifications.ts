import { type Kysely, sql } from "kysely";
import { columnTypes } from "../../columns.ts";

export const notificationsTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("notifications")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("type", "text", (column) => column.notNull())
        .addColumn(
            "from_account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("note_id", "text", (column) => column.references("notes.id").onDelete("cascade"))
        .addColumn(
            "share_id",
            "text",
            (column) => column.references("notes.id").onDelete("cascade"),
        )
        .addColumn("like_id", "text", (column) => column.references("likes.id").onDelete("cascade"))
        .addColumn(
            "reaction_id",
            "text",
            (column) => column.references("reactions.id").onDelete("cascade"),
        )
        .addColumn(
            "follow_id",
            "text",
            (column) => column.references("follows.id").onDelete("cascade"),
        )
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addColumn("group_key", "text")
        .addColumn("filtered", "boolean", (column) => column.notNull().defaultTo(false))
        .addColumn(
            "report_id",
            "text",
            (column) => column.references("reports.id").onDelete("cascade"),
        )
        .execute();
    await db.schema.createIndex("notifications_by_account").on("notifications")
        .columns(["account_id", "id"])
        .execute();
    await db.schema.createIndex("notifications_by_follow_id").on("notifications")
        .column("follow_id")
        .execute();
    await db.schema.createIndex("notifications_by_from_account_id").on("notifications")
        .column("from_account_id")
        .execute();
    await db.schema.createIndex("notifications_by_group").on("notifications")
        .columns(["account_id", "group_key", "id"])
        .execute();
    await db.schema.createIndex("notifications_by_like_id").on("notifications")
        .column("like_id")
        .execute();
    await db.schema.createIndex("notifications_by_note_id").on("notifications")
        .column("note_id")
        .execute();
    await db.schema.createIndex("notifications_by_reaction_id").on("notifications")
        .column("reaction_id")
        .execute();
    await db.schema.createIndex("notifications_by_report_id").on("notifications")
        .column("report_id")
        .execute();
    await db.schema.createIndex("notifications_by_share_id").on("notifications")
        .column("share_id")
        .execute();
    await db.schema.createIndex("notifications_filtered_by_sender").on("notifications")
        .columns(["account_id", "from_account_id"])
        .where(sql<boolean>`filtered`)
        .execute();

    await db.schema.createTable("notification_policies")
        .addColumn(
            "account_id",
            "text",
            (column) => column.primaryKey().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("for_not_following", "text", (column) => column.notNull())
        .addColumn("for_not_followers", "text", (column) => column.notNull())
        .addColumn("for_new_accounts", "text", (column) => column.notNull())
        .addColumn("for_private_mentions", "text", (column) => column.notNull())
        .addColumn("for_limited_accounts", "text", (column) => column.notNull())
        .addColumn("updated_at", types.timestamp, (column) => column.notNull())
        .addColumn("for_bots", "text", (column) => column.notNull().defaultTo("accept"))
        .execute();

    await db.schema.createTable("notification_requests")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn(
            "from_account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn(
            "last_note_id",
            "text",
            (column) => column.references("notes.id").onDelete("set null"),
        )
        .addColumn("notifications_count", "integer", (column) => column.notNull())
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addColumn("updated_at", types.timestamp, (column) => column.notNull())
        .execute();
    await db.schema.createIndex("notification_requests_by_last_note").on("notification_requests")
        .column("last_note_id")
        .execute();
    await db.schema.createIndex("notification_requests_by_pair").on("notification_requests")
        .unique()
        .columns(["account_id", "from_account_id"])
        .execute();
    await db.schema.createIndex("notification_requests_by_sender").on("notification_requests")
        .column("from_account_id")
        .execute();

    await db.schema.createTable("notification_permissions")
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn(
            "from_account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addPrimaryKeyConstraint("notification_permissions_pkey", ["account_id", "from_account_id"])
        .execute();
    await db.schema.createIndex("notification_permissions_by_sender").on("notification_permissions")
        .column("from_account_id")
        .execute();
};
