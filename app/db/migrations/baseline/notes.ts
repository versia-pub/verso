import { type Kysely, sql } from "kysely";
import { columnTypes, usesSqlite } from "../../columns.ts";

export const notesTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("notes")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn(
            "instance_id",
            "text",
            (column) => column.references("instances.id").onDelete("cascade"),
        )
        .addColumn("remote_id", "text")
        .addColumn("visibility", "text", (column) => column.notNull())
        .addColumn("content", "text", (column) => column.notNull())
        .addColumn("content_format", "text", (column) => column.notNull())
        .addColumn("content_html", "text", (column) => column.notNull())
        .addColumn("spoiler_text", "text", (column) => column.notNull().defaultTo(""))
        .addColumn("sensitive", "boolean", (column) => column.notNull().defaultTo(false))
        .addColumn("language", "text")
        .addColumn(
            "in_reply_to_id",
            "text",
            (column) => column.references("notes.id").onDelete("set null"),
        )
        .addColumn(
            "in_reply_to_account_id",
            "text",
            (column) => column.references("accounts.id").onDelete("set null"),
        )
        .addColumn("replies_count", "integer", (column) => column.notNull().defaultTo(0))
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addColumn("edited_at", types.timestamp)
        .addColumn("fetched_at", types.timestamp)
        .addColumn(
            "quote_id",
            "text",
            (column) => column.references("notes.id").onDelete("set null"),
        )
        .addColumn("likes_count", "integer", (column) => column.notNull().defaultTo(0))
        .addColumn(
            "reblog_of_id",
            "text",
            (column) => column.references("notes.id").onDelete("cascade"),
        )
        .addColumn("shares_count", "integer", (column) => column.notNull().defaultTo(0))
        .addColumn("thread_id", "text", (column) => column.notNull().defaultTo(""))
        .addColumn("html_version", "integer", (column) => column.notNull().defaultTo(0))
        .addColumn("url", "text")
        .addColumn("updated_at", types.timestamp)
        .execute();
    await db.schema.createIndex("notes_by_account").on("notes")
        .columns(["account_id", "id"])
        .execute();
    await db.schema.createIndex("notes_by_in_reply_to_account_id").on("notes")
        .column("in_reply_to_account_id")
        .execute();
    await db.schema.createIndex("notes_by_quote").on("notes")
        .columns(["quote_id", "id"])
        .execute();
    await db.schema.createIndex("notes_by_reblog").on("notes")
        .columns(["reblog_of_id", "id"])
        .execute();
    await db.schema.createIndex("notes_by_remote_id").on("notes")
        .unique()
        .columns(["instance_id", "remote_id"])
        .execute();
    await db.schema.createIndex("notes_by_reply").on("notes")
        .columns(["in_reply_to_id", "id"])
        .execute();
    await db.schema.createIndex("notes_by_share").on("notes")
        .unique()
        .columns(["account_id", "reblog_of_id"])
        .execute();
    await db.schema.createIndex("notes_public").on("notes")
        .column("id")
        .where(sql<boolean>`visibility = 'public' and reblog_of_id is null`)
        .execute();
    await db.schema.createIndex("notes_public_local").on("notes")
        .column("id")
        .where(sql<boolean>`visibility = 'public' and reblog_of_id is null
                and instance_id is null`)
        .execute();
    await db.schema.createIndex("notes_remote_by_age").on("notes")
        .columns(["created_at", "id"])
        .where(sql<boolean>`instance_id is not null`)
        .execute();

    await db.schema.createTable("note_mentions")
        .addColumn(
            "note_id",
            "text",
            (column) => column.notNull().references("notes.id").onDelete("cascade"),
        )
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addPrimaryKeyConstraint("note_mentions_pkey", ["note_id", "account_id"])
        .execute();
    await db.schema.createIndex("note_mentions_by_account").on("note_mentions")
        .column("account_id")
        .execute();

    await db.schema.createTable("note_tags")
        .addColumn(
            "note_id",
            "text",
            (column) => column.notNull().references("notes.id").onDelete("cascade"),
        )
        .addColumn("name", "text", (column) => column.notNull().references("tags.name"))
        .addPrimaryKeyConstraint("note_tags_pkey", ["note_id", "name"])
        .execute();
    // On Postgres, `text_pattern_ops` compares bytes, so a prefix is a range of the index under any
    // collation. SQLite's indexes already do.
    if (usesSqlite(db)) {
        await db.schema.createIndex("note_tags_by_name").on("note_tags")
            .columns(["name", "note_id"])
            .execute();
    } else {
        await sql`CREATE INDEX note_tags_by_name ON note_tags (name text_pattern_ops, note_id)`
            .execute(db);
    }

    await db.schema.createTable("note_versions")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "note_id",
            "text",
            (column) => column.notNull().references("notes.id").onDelete("cascade"),
        )
        .addColumn("content_html", "text", (column) => column.notNull())
        .addColumn("spoiler_text", "text", (column) => column.notNull())
        .addColumn("sensitive", "boolean", (column) => column.notNull())
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addColumn("media", types.json, (column) => column.notNull().defaultTo(sql`'[]'`))
        .addColumn("poll_options", types.json)
        .addColumn("html_version", "integer", (column) => column.notNull().defaultTo(0))
        .execute();
    await db.schema.createIndex("note_versions_by_note").on("note_versions")
        .columns(["note_id", "id"])
        .execute();

    await db.schema.createTable("note_pins")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn(
            "note_id",
            "text",
            (column) => column.notNull().references("notes.id").onDelete("cascade"),
        )
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .execute();
    await db.schema.createIndex("note_pins_by_note").on("note_pins")
        .column("note_id")
        .execute();
    await db.schema.createIndex("note_pins_by_pair").on("note_pins")
        .unique()
        .columns(["account_id", "note_id"])
        .execute();

    await db.schema.createTable("remote_note_totals")
        .addColumn(
            "note_id",
            "text",
            (column) => column.primaryKey().references("notes.id").onDelete("cascade"),
        )
        .addColumn("likes", "integer")
        .addColumn("shares", "integer")
        .addColumn("replies", "integer")
        .addColumn("fetched_at", types.timestamp, (column) => column.notNull())
        .execute();

    await db.schema.createTable("bookmarks")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn(
            "note_id",
            "text",
            (column) => column.notNull().references("notes.id").onDelete("cascade"),
        )
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .execute();
    await db.schema.createIndex("bookmarks_by_note").on("bookmarks")
        .column("note_id")
        .execute();
    await db.schema.createIndex("bookmarks_by_pair").on("bookmarks")
        .unique()
        .columns(["account_id", "note_id"])
        .execute();

    await db.schema.createTable("thread_mutes")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("thread_id", "text", (column) => column.notNull())
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .execute();
    await db.schema.createIndex("thread_mutes_by_pair").on("thread_mutes")
        .unique()
        .columns(["account_id", "thread_id"])
        .execute();

    await db.schema.createTable("reply_backfills")
        .addColumn(
            "note_id",
            "text",
            (column) => column.primaryKey().references("notes.id").onDelete("cascade"),
        )
        .addColumn("fetched_at", types.timestamp, (column) => column.notNull())
        .execute();

    await db.schema.createTable("async_refreshes")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn("started_at", types.timestamp, (column) => column.notNull())
        .addColumn("finished_at", types.timestamp)
        .addColumn("result_count", "integer", (column) => column.notNull().defaultTo(0))
        .execute();

    await db.schema.createTable("idempotency_keys")
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("key", "text", (column) => column.notNull())
        .addColumn("note_id", "text")
        .addColumn("scheduled_note_id", "text")
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addPrimaryKeyConstraint("idempotency_keys_pkey", ["account_id", "key"])
        .execute();
    await db.schema.createIndex("idempotency_keys_by_created_at").on("idempotency_keys")
        .column("created_at")
        .execute();
};
