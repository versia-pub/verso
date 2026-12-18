# Database

Verso talks to its database through [Kysely](https://kysely.dev), a typed SQL query builder. The
same queries run on three databases:

| Database   | Driver                 | Used for                                  |
| ---------- | ---------------------- | ----------------------------------------- |
| PostgreSQL | `pg`                   | production                                |
| SQLite     | Deno's `node:sqlite`   | small instances in one process, and tests |
| PGlite     | `@electric-sql/pglite` | tests: PostgreSQL compiled to WebAssembly |

Config picks Postgres or SQLite with `database = { postgres = "…" }` or `{ sqlite = "…" }`.
[`app/db/database.ts`](../app/db/database.ts) opens it, and [`app/tables.ts`](../app/tables.ts)
lists every table in the `Database` type. Each table's columns are in its module's `tables.ts`.

## Writing queries

Queries live in `*_queries.ts` files, and nowhere else. Each one is a function named for what it
does, taking the context first:

```ts
/** The markers of `accountId` in those of `timelines` it has one in. */
export const markersOf = async (
    ctx: Context,
    accountId: string,
    timelines: readonly Timeline[],
): Promise<MarkerRow[]> => {
    if (timelines.length === 0) return [];

    return await ctx.db.selectFrom("markers").selectAll()
        .where("account_id", "=", accountId)
        .where("timeline", "in", timelines)
        .execute();
};
```

Always use `ctx.db`. Inside `ctx.transaction` it's the transaction, so the same function works both
in and out of one.

Take the time from `ctx.clock.now()`, never from `now()` or a column default. SQLite stores times as
text, and its own format would sort wrongly against Verso's.

Only write your own module's tables. To filter by another module's data, use its subquery helper,
such as `followerIdsQuery(ctx, accountId)` from `graph`, in a `where … in`. Reading another module's
table directly is fine when it saves a query, as long as the file's comment says so, as the search
module's query files do.

Databases limit how many values a query can bind, so split long lists of ids with `batchesOf` from
[`app/db/batches.ts`](../app/db/batches.ts), 1,000 at a time. Don't pass an array as a single value,
as in `= any(${ids})`: the `jsonValues` plugin sends arrays as JSON. Use `in` instead.

## Helpers

| File             | What it gives you                                                          |
| ---------------- | -------------------------------------------------------------------------- |
| `paging.ts`      | `readPage`: Mastodon's `max_id`, `since_id` and `min_id` paging            |
| `batches.ts`     | `batchesOf` and `batchSize`                                                |
| `count.ts`       | `countAll` and `readCount`, since drivers return counts as different types |
| `locking.ts`     | `skippingLocked` for job claims, `lockKey` for advisory locks              |
| `notify.ts`      | `notify`: a Postgres `NOTIFY`, sent on commit; nothing on SQLite           |
| `columns.ts`     | column types for migrations, `usesSqlite`, `checkForeignKeys`              |
| `json_values.ts` | sends objects and arrays as JSON                                           |
| `sqlite.ts`      | the SQLite dialect                                                         |

All of these are in [`app/db/`](../app/db/).

## Postgres and SQLite differences

The schema is the same on both, with these differences:

- Times are `timestamptz` on Postgres and ISO 8601 text on SQLite. JSON is `jsonb` on Postgres and
  text on SQLite. Migrations use `columnTypes(db).timestamp` and `.json` from `columns.ts`, and the
  SQLite dialect turns them back into `Date`s and objects when reading, by the column's declared
  type. Booleans are 1 and 0 on SQLite, converted the same way.
- There are no array columns. Lists are join tables, such as `note_tags`.
- On Postgres, workers claim jobs with `FOR UPDATE SKIP LOCKED`, and `lockKey` takes an advisory
  lock. SQLite lets one writer in at a time, so both do nothing there. SQLite transactions begin
  with `begin immediate`, so a writer waits for another instead of failing.
- Search uses Postgres full-text search and SQLite's FTS5, in
  [`app/search/index_queries.ts`](../app/search/index_queries.ts).
- Messages between processes use `LISTEN` and `NOTIFY`. SQLite has neither, so each process only
  hears its own messages, and workers poll for jobs.

Branch on `usesSqlite(ctx.db)` only when you must, and keep the branch inside a query file or
migration.

On SQLite, Verso opens the file in WAL mode, so `serve` and `work` can share it. On Postgres, the
database must be UTF-8, or search misses words with letters outside ASCII.

## Migrations

Migrations are in [`app/db/migrations/`](../app/db/migrations/), numbered in order and listed in
`mod.ts`. The first, `0001_baseline`, creates every table, with one file per owner module in
`baseline/`. Each later migration is one file. `verso migrate` applies the pending ones.

```ts
export const markers: Migration = {
    up: async (db: Kysely<unknown>) => {
        await db.schema.createTable("markers")
            .addColumn(
                "account_id",
                "text",
                (column) => column.notNull().references("accounts.id").onDelete("cascade"),
            )
            .addColumn("timeline", "text", (column) => column.notNull())
            .addColumn("updated_at", columnTypes(db).timestamp, (column) => column.notNull())
            .addPrimaryKeyConstraint("markers_pkey", ["account_id", "timeline"])
            .execute();
    },
};
```

Migrations only go forward: there's no `down`, so to undo one, write another. Never change a
migration once it's released, because instances have already run it. All pending migrations run in
one transaction, on both databases, so if one fails, none are applied. Ids are `text` columns,
holding an 18-character id from `ctx.ids`.

SQLite changes most things about a table by copying it to a new one. Foreign keys are off while
migrating on SQLite, since dropping the old table would otherwise delete the rows that refer to it,
so a migration that rebuilds a table calls `checkForeignKeys` before it ends.

Migrations have no time limit. Queries are held to `statement_timeout_seconds` on Postgres, but
`verso migrate` opens the database without one.

After the schema, `verso migrate` also creates the instance's keys, registers or updates the Verso
Web app, and indexes any statuses and accounts that search hasn't indexed yet.

To add a table, see [Adding a table](guides/adding-a-table.md).

## Tests

Each test gets a new database with every migration run, from `migratedTestDatabase` in
[`app/db/testing.ts`](../app/db/testing.ts). Each test worker migrates one database the first time
it needs one, and every test gets a copy, which is much faster than migrating each. How the copy is
made depends on `VERSO_TEST_DATABASE`:

| Value             | Database                                                                 |
| ----------------- | ------------------------------------------------------------------------ |
| unset or `pglite` | PGlite, in the test process, loaded from a dump of the migrated database |
| `sqlite`          | SQLite, opened from a copy of the migrated database file                 |
| `postgresql://…`  | a new database on that server, made from a migrated template database    |

`node:sqlite` can't load a database from memory, so the SQLite copy goes through a file in `$TMPDIR`
that is deleted as soon as it is open. On a Postgres server, each worker makes a template named
`test_template_…`. Neither the templates nor the test databases are dropped, so use a throwaway
server.

[Testing](testing.md) says which tests `nix flake check` runs on each.
