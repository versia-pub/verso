import { type Kysely, sql } from "kysely";
import { usesSqlite } from "../../columns.ts";

/**
 * The words of `owner`'s rows, keyed by `key`: a tsvector with a GIN index on Postgres, and an FTS5
 * table on SQLite. Verso splits and folds the words itself, so both find the same rows.
 */
const searchTable = async (
    db: Kysely<unknown>,
    table: string,
    key: string,
    owner: string,
): Promise<void> => {
    if (!usesSqlite(db)) {
        await db.schema.createTable(table)
            .addColumn(
                key,
                "text",
                (column) => column.primaryKey().references(`${owner}.id`).onDelete("cascade"),
            )
            .addColumn("document", sql`tsvector`, (column) => column.notNull())
            .execute();
        await db.schema.createIndex(`${table}_by_document`).on(table)
            .using("gin")
            .column("document")
            .execute();
        return;
    }

    // Ids that are never reused, so one row's words can't be found as another's.
    await db.schema.createTable(table)
        .addColumn("id", "integer", (column) => column.primaryKey().autoIncrement())
        .addColumn(
            key,
            "text",
            (column) => column.notNull().unique().references(`${owner}.id`).onDelete("cascade"),
        )
        .execute();
    await sql`
        CREATE VIRTUAL TABLE ${sql.id(`${table}_text`)} USING fts5(
            text, content = '', contentless_delete = 1, tokenize = 'unicode61 remove_diacritics 0'
        )
    `.execute(db);
    // What the cascade does on Postgres: deleted words go with their row.
    await sql`
        CREATE TRIGGER ${sql.id(`${table}_deleted`)} AFTER DELETE ON ${sql.id(table)} BEGIN
            DELETE FROM ${sql.id(`${table}_text`)} WHERE rowid = old.id;
        END
    `.execute(db);
};

export const searchTables = async (db: Kysely<unknown>): Promise<void> => {
    await searchTable(db, "note_search", "note_id", "notes");
    await searchTable(db, "account_search", "account_id", "accounts");
};
