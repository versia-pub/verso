import { assert, assertEquals } from "@std/assert";
import { type Kysely, sql } from "kysely";
import { usesSqlite } from "./columns.ts";
import { migrated, migratedTestDatabase, testDatabase } from "./testing.ts";

const rows = async (db: Kysely<unknown>, query: ReturnType<typeof sql>) =>
    (await query.execute(db)).rows;

/** What a database is made of: its schema, and the rows its migrations left. */
const describe = async (db: Kysely<unknown>) => {
    const sqlite = usesSqlite(db);

    const schema = sqlite
        ? {
            objects: await rows(
                db,
                sql`select type, name, tbl_name, sql from sqlite_master order by type, name`,
            ),
            foreignKeys: await rows(db, sql`pragma foreign_keys`),
            journalMode: await rows(db, sql`pragma journal_mode`),
        }
        : {
            columns: await rows(
                db,
                sql`select table_name, column_name, ordinal_position, data_type, is_nullable,
                    column_default from information_schema.columns
                    where table_schema = 'public' order by 1, 3`,
            ),
            indexes: await rows(
                db,
                sql`select tablename, indexname, indexdef from pg_indexes
                    where schemaname = 'public' order by 1, 2`,
            ),
            constraints: await rows(
                db,
                sql`select conrelid::regclass::text as "table", conname,
                    pg_get_constraintdef(oid) as definition from pg_constraint
                    where connamespace = 'public'::regnamespace order by 1, 2`,
            ),
            triggers: await rows(
                db,
                sql`select tgrelid::regclass::text as "table", tgname, pg_get_triggerdef(oid)
                    as definition from pg_trigger where not tgisinternal order by 1, 2`,
            ),
        };

    const names = (await rows(
        db,
        sqlite
            ? sql<{ name: string }>`select name from sqlite_master where type = 'table'`
            : sql<{ name: string }>`select table_name as name from information_schema.tables
                where table_schema = 'public'`,
    )).map((row) => (row as { name: string }).name).sort();

    // The migration table also holds when each one ran, which differs between databases.
    const data = Object.fromEntries(
        await Promise.all(names.map(async (name) => {
            const query = name === "kysely_migration"
                ? sql`select name from ${sql.id(name)}`
                : sql`select * from ${sql.id(name)}`;
            const found = (await rows(db, query)).map((row) => Deno.inspect(row, { sorted: true }));

            return [name, found.sort()] as const;
        })),
    );

    return { schema, data };
};

Deno.test("a copy of the migrated database is the same as one migrated from scratch", async () => {
    await using fresh = await migrated(await testDatabase());
    await using copy = await migratedTestDatabase();

    const expected = await describe(fresh);
    const actual = await describe(copy);

    assert(Object.keys(expected.data).length > 50);
    assertEquals(actual.schema, expected.schema);
    assertEquals(actual.data, expected.data);
});

Deno.test("changes to a copy of the migrated database stay in that copy", async () => {
    await using first = await migratedTestDatabase();
    await using second = await migratedTestDatabase();

    await sql`delete from kysely_migration`.execute(first);

    assertEquals((await rows(first, sql`select name from kysely_migration`)).length, 0);
    assertEquals(await rows(second, sql`select name from kysely_migration`), [
        { name: "0001_baseline" },
        { name: "0002_media_duration" },
        { name: "0003_remove_resanitising_jobs" },
        { name: "0004_remove_async_refreshes" },
        { name: "0005_remove_trending_links" },
        { name: "0006_remove_prune_start_jobs" },
    ]);
});
