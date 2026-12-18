import type { Kysely } from "kysely";
import { columnTypes } from "../../columns.ts";

export const authTables = async (db: Kysely<unknown>): Promise<void> => {
    const types = columnTypes(db);

    await db.schema.createTable("apps")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn("name", "text", (column) => column.notNull())
        .addColumn("website", "text")
        .addColumn("redirect_uris", types.json, (column) => column.notNull())
        .addColumn("scopes", types.json, (column) => column.notNull())
        .addColumn("client_id", "text", (column) => column.notNull().unique())
        .addColumn("client_secret_hash", "text")
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .execute();

    await db.schema.createTable("oauth_flows")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn(
            "app_id",
            "text",
            (column) => column.notNull().references("apps.id").onDelete("cascade"),
        )
        .addColumn("redirect_uri", "text", (column) => column.notNull())
        .addColumn("scopes", types.json, (column) => column.notNull())
        .addColumn("state", "text")
        .addColumn("code_challenge", "text")
        .addColumn("issuer", "text")
        .addColumn("login", types.json)
        .addColumn(
            "account_id",
            "text",
            (column) => column.references("accounts.id").onDelete("cascade"),
        )
        .addColumn("code_hash", "text", (column) => column.unique())
        .addColumn("expires_at", types.timestamp, (column) => column.notNull())
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .addColumn("form_token", "text", (column) => column.notNull())
        .addColumn("code_used_at", types.timestamp)
        .addColumn("token_id", "text")
        .execute();
    await db.schema.createIndex("oauth_flows_by_account_id").on("oauth_flows")
        .column("account_id")
        .execute();
    await db.schema.createIndex("oauth_flows_by_app_id").on("oauth_flows")
        .column("app_id")
        .execute();

    await db.schema.createTable("access_tokens")
        .addColumn("id", "text", (column) => column.primaryKey())
        .addColumn("token_hash", "text", (column) => column.notNull().unique())
        .addColumn(
            "app_id",
            "text",
            (column) => column.notNull().references("apps.id").onDelete("cascade"),
        )
        .addColumn(
            "account_id",
            "text",
            (column) => column.references("accounts.id").onDelete("cascade"),
        )
        .addColumn("scopes", types.json, (column) => column.notNull())
        .addColumn("created_at", types.timestamp, (column) => column.notNull())
        .execute();
    await db.schema.createIndex("access_tokens_by_account").on("access_tokens")
        .column("account_id")
        .execute();
    await db.schema.createIndex("access_tokens_by_app_id").on("access_tokens")
        .column("app_id")
        .execute();
};
