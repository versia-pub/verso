import type { Kysely } from "kysely";
import { columnTypes } from "../../columns.ts";

export const graphTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("follows")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "follower_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn(
            "followee_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("accepted", "boolean", (column) => column.notNull())
        .addColumn("show_reblogs", "boolean", (column) => column.notNull().defaultTo(true))
        .addColumn("notify", "boolean", (column) => column.notNull().defaultTo(false))
        .addColumn("languages", types.json)
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .execute();
    await db.schema.createIndex("follows_by_followee").on("follows")
        .columns(["followee_id", "accepted", "id"])
        .execute();
    await db.schema.createIndex("follows_by_follower").on("follows")
        .columns(["follower_id", "accepted", "id"])
        .execute();
    await db.schema.createIndex("follows_by_pair").on("follows")
        .unique()
        .columns(["follower_id", "followee_id"])
        .execute();

    await db.schema.createTable("blocks")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn(
            "target_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .execute();
    await db.schema.createIndex("blocks_by_pair").on("blocks")
        .unique()
        .columns(["account_id", "target_id"])
        .execute();
    await db.schema.createIndex("blocks_by_target").on("blocks")
        .column("target_id")
        .execute();

    await db.schema.createTable("mutes")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn(
            "target_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("notifications", "boolean", (column) => column.notNull())
        .addColumn("expires_at", types.timestamp)
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .execute();
    await db.schema.createIndex("mutes_by_pair").on("mutes")
        .unique()
        .columns(["account_id", "target_id"])
        .execute();
    await db.schema.createIndex("mutes_by_target").on("mutes")
        .column("target_id")
        .execute();

    await db.schema.createTable("account_notes")
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn(
            "target_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("comment", "text", (column) => column.notNull())
        .addColumn("updated_at", types.timestamp, (column) => column.notNull())
        .addPrimaryKeyConstraint("account_notes_pkey", ["account_id", "target_id"])
        .execute();
    await db.schema.createIndex("account_notes_by_target").on("account_notes")
        .column("target_id")
        .execute();

    await db.schema.createTable("account_domain_blocks")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("domain", "text", (column) => column.notNull())
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .execute();
    await db.schema.createIndex("account_domain_blocks_by_pair").on("account_domain_blocks")
        .unique()
        .columns(["account_id", "domain"])
        .execute();

    await db.schema.createTable("endorsements")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn(
            "target_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .execute();
    await db.schema.createIndex("endorsements_by_pair").on("endorsements")
        .unique()
        .columns(["account_id", "target_id"])
        .execute();
    await db.schema.createIndex("endorsements_by_target").on("endorsements")
        .column("target_id")
        .execute();

    await db.schema.createTable("move_subscribers")
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("host", "text", (column) => column.notNull())
        .addColumn("remote_id", "text", (column) => column.notNull())
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addPrimaryKeyConstraint("move_subscribers_pkey", ["account_id", "host", "remote_id"])
        .execute();
    await db.schema.createIndex("move_subscribers_by_created_at").on("move_subscribers")
        .column("created_at")
        .execute();
};
