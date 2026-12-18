import { type Kysely, sql } from "kysely";
import { columnTypes } from "../../columns.ts";

export const accountsTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("accounts")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn("username", "text", (column) => column.notNull())
        .addColumn("instance_id", "text", (column) => column.references("instances.id"))
        .addColumn("remote_id", "text")
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addColumn("display_name", "text", (column) => column.notNull().defaultTo(""))
        .addColumn("note", "text", (column) => column.notNull().defaultTo(""))
        .addColumn("fields", types.json, (column) => column.notNull().defaultTo(sql`'[]'`))
        .addColumn("locked", "boolean", (column) => column.notNull().defaultTo(false))
        .addColumn("bot", "boolean", (column) => column.notNull().defaultTo(false))
        .addColumn("discoverable", "boolean", (column) => column.notNull().defaultTo(false))
        .addColumn("indexable", "boolean", (column) => column.notNull().defaultTo(false))
        .addColumn("hide_collections", "boolean", (column) => column.notNull().defaultTo(false))
        .addColumn("default_visibility", "text", (column) => column.notNull().defaultTo("public"))
        .addColumn("default_sensitive", "boolean", (column) => column.notNull().defaultTo(false))
        .addColumn("default_language", "text", (column) => column.notNull().defaultTo(""))
        .addColumn("statuses_count", "integer", (column) => column.notNull().defaultTo(0))
        .addColumn("followers_count", "integer", (column) => column.notNull().defaultTo(0))
        .addColumn("following_count", "integer", (column) => column.notNull().defaultTo(0))
        .addColumn("last_status_at", types.timestamp)
        .addColumn("note_format", "text", (column) => column.notNull().defaultTo("text/plain"))
        .addColumn("note_html", "text", (column) => column.notNull().defaultTo(""))
        .addColumn("fetched_at", types.timestamp)
        .addColumn("trendable", "boolean")
        .addColumn(
            "attribution_domains",
            types.json,
            (column) => column.notNull().defaultTo(sql`'[]'`),
        )
        .addColumn("show_media", "boolean", (column) => column.notNull().defaultTo(true))
        .addColumn("show_media_replies", "boolean", (column) => column.notNull().defaultTo(true))
        .addColumn("show_featured", "boolean", (column) => column.notNull().defaultTo(true))
        .addColumn("html_version", "integer", (column) => column.notNull().defaultTo(0))
        .addColumn("suspended_at", types.timestamp)
        .addColumn("silenced_at", types.timestamp)
        .addColumn("deleted_at", types.timestamp)
        .addColumn("previous_host", "text")
        .addColumn("previous_id", "text")
        .addColumn(
            "moved_to_account_id",
            "text",
            (column) => column.references("accounts.id").onDelete("set null"),
        )
        .addColumn("moved_at", types.timestamp)
        .addColumn("pronouns", types.json, (column) => column.notNull().defaultTo(sql`'{}'`))
        .addColumn("birthday", "text")
        .addColumn("location", "text")
        .addColumn("timezone", "text")
        .addColumn("url", "text")
        .addColumn("updated_at", types.timestamp)
        .execute();
    await db.schema.createIndex("accounts_by_moved_to").on("accounts")
        .column("moved_to_account_id")
        .execute();
    await db.schema.createIndex("accounts_by_remote_id").on("accounts")
        .unique()
        .columns(["instance_id", "remote_id"])
        .execute();
    // Postgres treats nulls as distinct, so local accounts are keyed on an empty instance.
    await db.schema.createIndex("accounts_by_username").on("accounts")
        .unique()
        .column(sql`coalesce(instance_id, '')`)
        .column(sql`lower(username)`)
        .execute();
    await db.schema.createIndex("accounts_remote_by_fetch").on("accounts")
        .columns(["fetched_at", "id"])
        .where(sql<boolean>`instance_id is not null`)
        .execute();

    await db.schema.createTable("identities")
        .addColumn("issuer", "text", (column) => column.notNull())
        .addColumn("subject", "text", (column) => column.notNull())
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addPrimaryKeyConstraint("identities_pkey", ["issuer", "subject"])
        .execute();
    await db.schema.createIndex("identities_by_account").on("identities")
        .column("account_id")
        .execute();

    await db.schema.createTable("roles")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn("name", "text", (column) => column.notNull())
        .addColumn("description", "text", (column) => column.notNull().defaultTo(""))
        .addColumn("permissions", types.json, (column) => column.notNull())
        .addColumn("priority", "integer", (column) => column.notNull().defaultTo(0))
        .addColumn("visible", "boolean", (column) => column.notNull().defaultTo(false))
        .addColumn("color", "text", (column) => column.notNull().defaultTo(""))
        .addColumn("icon", "text")
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .execute();
    await db.schema.createIndex("roles_by_name").on("roles")
        .unique()
        .column(sql`lower(name)`)
        .execute();

    await db.schema.createTable("account_roles")
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn(
            "role_id",
            "text",
            (column) => column.notNull().references("roles.id").onDelete("cascade"),
        )
        .addColumn("issuer", "text")
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .execute();
    await db.schema.createIndex("account_roles_by_role").on("account_roles")
        .column("role_id")
        .execute();
    // Postgres treats nulls as distinct, so an admin's assignments are keyed on an empty issuer.
    await db.schema.createIndex("account_roles_by_source").on("account_roles")
        .unique()
        .column("account_id")
        .column("role_id")
        .column(sql`coalesce(issuer, '')`)
        .execute();

    await db.schema.createTable("web_preferences")
        .addColumn(
            "account_id",
            "text",
            (column) => column.primaryKey().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("data", "text", (column) => column.notNull())
        .addColumn("version", "integer", (column) => column.notNull())
        .addColumn("updated_at", types.timestamp, (column) => column.notNull())
        .execute();
};

export const accountMediaTables = async (db: Kysely<unknown>): Promise<void> => {
    await db.schema.alterTable("accounts")
        .addColumn(
            "avatar_id",
            "text",
            (column) => column.references("media.id").onDelete("set null"),
        )
        .execute();
    await db.schema.alterTable("accounts")
        .addColumn(
            "header_id",
            "text",
            (column) => column.references("media.id").onDelete("set null"),
        )
        .execute();
    await db.schema.createIndex("accounts_by_avatar_id").on("accounts")
        .column("avatar_id")
        .execute();
    await db.schema.createIndex("accounts_by_header_id").on("accounts")
        .column("header_id")
        .execute();

    await db.schema.createTable("account_decorations")
        .addColumn(
            "account_id",
            "text",
            (column) => column.notNull().references("accounts.id").onDelete("cascade"),
        )
        .addColumn("kind", "text", (column) => column.notNull())
        .addColumn("position", "integer", (column) => column.notNull())
        .addColumn(
            "media_id",
            "text",
            (column) => column.notNull().references("media.id").onDelete("cascade"),
        )
        .addPrimaryKeyConstraint("account_decorations_pkey", ["account_id", "kind", "position"])
        .execute();
    await db.schema.createIndex("account_decorations_by_media").on("account_decorations")
        .column("media_id")
        .execute();
};
