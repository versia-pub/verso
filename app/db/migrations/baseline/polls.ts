import { type Kysely, sql } from "kysely";
import { columnTypes } from "../../columns.ts";

export const pollsTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("polls")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "note_id",
            "text",
            (column) => column.notNull().unique().references("notes.id").onDelete("cascade"),
        )
        .addColumn("multiple", "boolean", (column) => column.notNull())
        .addColumn("hide_totals", "boolean", (column) => column.notNull())
        .addColumn("expires_at", types.timestamp)
        .addColumn("voters_count", "integer")
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addColumn("ended_at", types.timestamp)
        .execute();
    await db.schema.createIndex("polls_ending").on("polls")
        .column("expires_at")
        .where(sql<boolean>`ended_at is null`)
        .execute();

    await db.schema.createTable("poll_options")
        .addColumn(
            "poll_id",
            "text",
            (column) => column.notNull().references("polls.id").onDelete("cascade"),
        )
        .addColumn("position", "integer", (column) => column.notNull())
        .addColumn("title", "text", (column) => column.notNull())
        .addColumn("votes_count", "integer", (column) => column.notNull().defaultTo(0))
        .addPrimaryKeyConstraint("poll_options_pkey", ["poll_id", "position"])
        .execute();

    await db.schema.createTable("poll_votes")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "poll_id",
            "text",
            (column) => column.notNull().references("polls.id").onDelete("cascade"),
        )
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("choice", "integer", (column) => column.notNull())
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .execute();
    await db.schema.createIndex("poll_votes_by_account").on("poll_votes")
        .column("account_id")
        .execute();
    await db.schema.createIndex("poll_votes_by_voter").on("poll_votes")
        .unique()
        .columns(["poll_id", "account_id", "choice"])
        .execute();

    await db.schema.createTable("poll_ballots")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "poll_id",
            "text",
            (column) => column.notNull().references("polls.id").onDelete("cascade"),
        )
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("remote_id", "text")
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addColumn("updated_at", types.timestamp)
        .execute();
    await db.schema.createIndex("poll_ballots_by_account").on("poll_ballots")
        .column("account_id")
        .execute();
    await db.schema.createIndex("poll_ballots_by_remote_id").on("poll_ballots")
        .column("remote_id")
        .execute();
    await db.schema.createIndex("poll_ballots_by_voter").on("poll_ballots")
        .unique()
        .columns(["poll_id", "account_id"])
        .execute();
};
