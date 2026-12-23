import { assert, assertEquals, assertRejects } from "@std/assert";
import { type Kysely, sql } from "kysely";
import { checkForeignKeys } from "./columns.ts";
import type { Database } from "../tables.ts";
import { firstMigratedAt, migrate } from "./migrate.ts";
import { migrations } from "./migrations/mod.ts";
import { testDatabase, testDatabaseKind } from "./testing.ts";

const createNotes = {
    up: async (db: Kysely<unknown>) => {
        await db.schema.createTable("notes")
            .addColumn("id", "integer", (column) => column.primaryKey())
            .execute();
    },
};

const addText = {
    up: async (db: Kysely<unknown>) => {
        await db.schema.alterTable("notes").addColumn("text", "text").execute();
    },
};

const failing = {
    up: async (db: Kysely<unknown>) => {
        await db.schema.createTable("half_done").addColumn("id", "integer")
            .execute();

        await sql`not sql`.execute(db);
    },
};

const tables = async (db: Kysely<unknown>) =>
    (await db.introspection.getTables())
        .map((table) => table.name)
        .filter((name) => !name.startsWith("kysely_"))
        .toSorted();

Deno.test("migrations run in name order, once each", async () => {
    await using db = await testDatabase();

    assertEquals(
        await migrate(db, {
            "0002_add_text": addText,
            "0001_notes": createNotes,
        }),
        { ok: true, applied: ["0001_notes", "0002_add_text"] },
    );

    assertEquals(
        await migrate(db, {
            "0001_notes": createNotes,
            "0002_add_text": addText,
        }),
        { ok: true, applied: [] },
    );

    assertEquals(await tables(db), ["notes"]);
});

Deno.test("if one migration fails, none are applied", async () => {
    await using db = await testDatabase();

    const result = await migrate(db, {
        "0001_notes": createNotes,
        "0002_failing": failing,
        "0003_add_text": addText,
    });

    assertEquals(result.ok, false);
    assertEquals(await tables(db), []);

    assertEquals(await migrate(db, { "0001_notes": createNotes }), {
        ok: true,
        applied: ["0001_notes"],
    });
});

Deno.test("Verso's own migrations apply cleanly", async () => {
    await using db = await testDatabase();

    assertEquals((await migrate(db)).ok, true);
});

/** A parent table with a child whose rows are deleted with their parent. */
const createFamily = {
    up: async (db: Kysely<unknown>) => {
        await sql`create table parents (id text primary key)`.execute(db);
        await sql`create table children (
            id text primary key,
            parent_id text not null references parents (id) on delete cascade
        )`.execute(db);
        await sql`insert into parents values ('p')`.execute(db);
        await sql`insert into children values ('c', 'p')`.execute(db);
    },
};

/** Rebuilds `parents` the way SQLite changes a table, copying the rows that `copy` selects. */
const rebuildParents = (copy: string) => ({
    up: async (db: Kysely<unknown>) => {
        await sql`create table parents_new (id text primary key, name text)`.execute(db);
        await sql.raw(`insert into parents_new (id) select id from parents ${copy}`).execute(db);
        await sql`drop table parents`.execute(db);
        await sql`alter table parents_new rename to parents`.execute(db);
        await checkForeignKeys(db);
    },
});

const notSqlite = testDatabaseKind !== "sqlite";

Deno.test({
    name: "rebuilding a table on SQLite keeps the rows that refer to it",
    ignore: notSqlite,
    fn: async () => {
        await using db = await testDatabase();
        await migrate(db, { "0001_family": createFamily });

        const result = await migrate(db, {
            "0001_family": createFamily,
            "0002_rebuild": rebuildParents(""),
        });
        const children = await sql`select id from children`.execute(db);
        const { rows: [pragma] } = await sql`PRAGMA foreign_keys`.execute(db);

        assertEquals(result, { ok: true, applied: ["0002_rebuild"] });
        assertEquals(children.rows, [{ id: "c" }]);
        assertEquals(pragma, { foreign_keys: 1 });
    },
});

Deno.test({
    name: "a rebuild on SQLite that loses a referenced row fails, and changes nothing",
    ignore: notSqlite,
    fn: async () => {
        await using db = await testDatabase();
        await migrate(db, { "0001_family": createFamily });

        const result = await migrate(db, {
            "0001_family": createFamily,
            "0002_rebuild": rebuildParents("where false"),
        });
        const parents = await sql`select * from parents`.execute(db);

        assertEquals(result.ok, false);
        assertEquals(parents.rows, [{ id: "p" }]);
    },
});

Deno.test("the database was set up when its first migration ran", async () => {
    await using db = await testDatabase();

    await assertRejects(
        () => firstMigratedAt(db, { "1_notes": createNotes }),
        Error,
        "The database isn't set up",
    );

    const before = Date.now();
    await migrate(db, { "1_notes": createNotes });
    const after = Date.now();
    await new Promise((resolve) => setTimeout(resolve, 5));
    await migrate(db, { "1_notes": createNotes, "2_text": addText });

    const setUp = (await firstMigratedAt(db, { "1_notes": createNotes, "2_text": addText }))
        .getTime();
    assert(before <= setUp && setUp <= after, `${before} <= ${setUp} <= ${after}`);
});

Deno.test("foreign keys are not deferrable once the migrations have run", async () => {
    await using db = await testDatabase<Database>();
    assertEquals((await migrate(db)).ok, true);

    if (testDatabaseKind === "sqlite") return;

    const { rows } = await sql<{ total: number; deferrable: number }>`
        select count(*)::int as total, count(*) filter (where condeferrable)::int as deferrable
        from pg_constraint where contype = 'f'`.execute(db);

    assert(rows[0].total > 0);
    assertEquals(rows[0].deferrable, 0);
});

/** Verso's migrations up to the one named `last`. */
const migrationsUpTo = (last: string) =>
    Object.fromEntries(Object.entries(migrations).filter(([name]) => name <= last));

Deno.test("media stored before it had a duration keeps none", async () => {
    await using db = await testDatabase();
    await migrate(db, migrationsUpTo("0001_baseline"));
    await sql`insert into media (id, media_type, created_at)
        values ('old', 'video/mp4', '2026-01-01T00:00:00.000Z')`.execute(db);

    const result = await migrate(db, migrationsUpTo("0002_media_duration"));

    assertEquals(result, { ok: true, applied: ["0002_media_duration"] });
    const { rows } = await sql`select duration from media`.execute(db);
    assertEquals(rows, [{ duration: null }]);
});

Deno.test("jobs that sanitised stored HTML again are deleted, and other jobs are kept", async () => {
    await using db = await testDatabase<Database>();
    await migrate(db, migrationsUpTo("0002_media_duration"));
    const at = new Date("2026-01-01T00:00:00Z");
    const job = {
        payload: {},
        run_at: at,
        attempts: 0,
        max_attempts: 1,
        created_at: at,
        keep_until: new Date("9999-12-31T00:00:00Z"),
        finished_at: at,
    };
    await db.insertInto("jobs")
        .values([
            { ...job, id: "start", queue: "html-resanitise-start" },
            { ...job, id: "batch", queue: "html-resanitise" },
            { ...job, id: "other", queue: "deliver" },
        ])
        .execute();

    const result = await migrate(db, migrationsUpTo("0003_remove_resanitising_jobs"));

    assertEquals(result, { ok: true, applied: ["0003_remove_resanitising_jobs"] });
    assertEquals(await db.selectFrom("jobs").select("id").execute(), [{ id: "other" }]);
});

Deno.test("dropping trending links keeps the preview cards", async () => {
    await using db = await testDatabase();
    await migrate(db, migrationsUpTo("0004_remove_async_refreshes"));
    await sql`insert into preview_cards (id, url, title, description, author_name, author_url,
            provider_name, provider_url, image_description, link_type, fetched_at, trendable)
        values ('card', 'https://news.example/story', 'A story', 'What happened', '', '', 'News',
            'https://news.example', '', 'article', '2026-01-01T00:00:00.000Z', null)`.execute(db);
    await sql`insert into trending_links (card_id, score, max_score, max_score_at)
        values ('card', 1, 1, '2026-01-01T00:00:00.000Z')`.execute(db);
    await sql`insert into preview_card_providers (domain, trendable)
        values ('news.example', true)`.execute(db);

    const result = await migrate(db, migrationsUpTo("0005_remove_trending_links"));

    assertEquals(result, { ok: true, applied: ["0005_remove_trending_links"] });
    const { rows } = await sql`select id, url, title, description, provider_name
        from preview_cards`.execute(db);
    assertEquals(rows, [{
        id: "card",
        url: "https://news.example/story",
        title: "A story",
        description: "What happened",
        provider_name: "News",
    }]);
    const tables = await db.introspection.getTables();
    const names = tables.map((table) => table.name);
    assertEquals(names.includes("trending_links"), false);
    assertEquals(names.includes("preview_card_providers"), false);
    const columns = tables.find((table) => table.name === "preview_cards")?.columns
        .map((column) => column.name);
    assertEquals(columns?.includes("url"), true);
    assertEquals(columns?.includes("trendable"), false);
    assertEquals(columns?.includes("link_type"), false);
});

Deno.test("jobs that started pruning passes are deleted, and those that prune are kept", async () => {
    await using db = await testDatabase<Database>();
    await migrate(db, migrationsUpTo("0005_remove_trending_links"));
    const at = new Date("2026-01-01T00:00:00Z");
    const queues = [
        "remote-statuses-prune",
        "remote-accounts-prune",
        "preview-cards-prune",
        "remote-media-prune",
    ];
    const job = { payload: {}, run_at: at, attempts: 0, max_attempts: 10, created_at: at };
    await db.insertInto("jobs")
        .values(
            queues.flatMap((queue) => [
                { ...job, id: queue, queue },
                { ...job, id: `${queue}-start`, queue: `${queue}-start` },
            ]),
        )
        .execute();

    const result = await migrate(db, migrationsUpTo("0006_remove_prune_start_jobs"));

    assertEquals(result, { ok: true, applied: ["0006_remove_prune_start_jobs"] });
    const left = await db.selectFrom("jobs").select("queue").orderBy("queue").execute();
    assertEquals(left.map((row) => row.queue), queues.toSorted());
});
