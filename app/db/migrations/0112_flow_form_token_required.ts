import { type Kysely, sql } from "kysely";
import type { Migration } from "kysely/migration";
import { checkForeignKeys, columnTypes, usesSqlite } from "../columns.ts";

/** Every flow has a form token. Flows from before `0007_flow_form_tokens` have long expired. */
export const flowFormTokenRequired: Migration = {
    up: async (db: Kysely<unknown>) => {
        await sql`delete from oauth_flows where form_token is null`.execute(db);

        if (!usesSqlite(db)) {
            await db.schema.alterTable("oauth_flows")
                .alterColumn("form_token", (column) => column.setNotNull())
                .execute();
            return;
        }

        // SQLite can't change a column, so the table is rebuilt with it.
        const types = columnTypes(db);

        await db.schema.createTable("oauth_flows_new")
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

        await sql`insert into oauth_flows_new
            (id, app_id, redirect_uri, scopes, state, code_challenge, issuer, login, account_id,
                code_hash, expires_at, created_at, form_token, code_used_at, token_id)
            select id, app_id, redirect_uri, scopes, state, code_challenge, issuer, login,
                account_id, code_hash, expires_at, created_at, form_token, code_used_at, token_id
            from oauth_flows`.execute(db);
        await db.schema.dropTable("oauth_flows").execute();
        await db.schema.alterTable("oauth_flows_new").renameTo("oauth_flows").execute();

        for (const column of ["app_id", "account_id"]) {
            await db.schema.createIndex(`oauth_flows_by_${column}`).on("oauth_flows")
                .column(column).execute();
        }

        await checkForeignKeys(db);
    },
};
