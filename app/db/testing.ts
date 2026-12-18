import { PGlite } from "@electric-sql/pglite";
import { type Kysely, PGliteDialect, PostgresDialect, sql } from "kysely";
import { backup, DatabaseSync } from "node:sqlite";
import { connect, postgresPool } from "./database.ts";
import { migrate } from "./migrate.ts";
import { sqliteDialect } from "./sqlite.ts";

/**
 * The database tests run on, chosen by `VERSO_TEST_DATABASE`: `pglite` (the default), `sqlite`, or
 * the URL of a PostgreSQL server that tests may create databases on.
 */
export const testDatabaseKind: string = Deno.env.get("VERSO_TEST_DATABASE") ??
    "pglite";

const postgresDialect = (url: string) => new PostgresDialect({ pool: postgresPool(url) });

/** The error code for a template that sessions are still connected to. */
const objectInUse = "55006";

/**
 * Creates a database on the test server, empty or a copy of `template`, and returns its URL. A
 * template's last session can take a moment to end after its connection closes, so that error is
 * retried.
 */
const createPostgresDatabase = async (prefix: string, template?: string): Promise<string> => {
    const url = new URL(testDatabaseKind);
    const name = `${prefix}_${crypto.randomUUID().replaceAll("-", "")}`;
    const statement = template
        ? sql`create database ${sql.id(name)} template ${sql.id(template)}`
        : sql`create database ${sql.id(name)}`;

    await using server = connect(postgresDialect(url.href));
    for (let attempt = 1;; attempt++) {
        try {
            await statement.execute(server);
            break;
        } catch (error) {
            const busy = error instanceof Error && "code" in error && error.code === objectInUse;
            if (!busy || attempt === 100) throw error;

            await new Promise((resolve) => setTimeout(resolve, 25));
        }
    }

    url.pathname = `/${name}`;
    return url.href;
};

/** The URL of a new, empty PostgreSQL database, or `undefined` when tests run in-process. */
export const testPostgresUrl = async (): Promise<string | undefined> =>
    testDatabaseKind === "pglite" || testDatabaseKind === "sqlite"
        ? undefined
        : await createPostgresDatabase("test");

/**
 * `pglite`, which collects garbage when it is closed. A closed PGlite keeps about 200 MB of memory
 * until V8 collects it, which can take a while, so a worker running many tests held gigabytes.
 * The test task passes `--expose-gc` for this.
 */
const collectingOnClose = (pglite: PGlite): PGlite => {
    const close = pglite.close.bind(pglite);

    pglite.close = async () => {
        await close();
        (globalThis as { gc?: () => void }).gc?.();
    };

    return pglite;
};

/** A new, empty database for one test. */
export const testDatabase = async <DB>(): Promise<Kysely<DB>> => {
    const postgres = await testPostgresUrl();

    if (postgres) return connect(postgresDialect(postgres));

    if (testDatabaseKind === "sqlite") return connect(sqliteDialect(new DatabaseSync(":memory:")));

    return connect(new PGliteDialect({ pglite: collectingOnClose(await PGlite.create()) }));
};

/** `db`, with every migration run. If they fail, it is closed. */
export const migrated = async <DB>(db: Kysely<DB>): Promise<Kysely<DB>> => {
    const result = await migrate(db);
    if (result.ok) return db;

    await db.destroy();
    throw result.error;
};

/** The data directory of a PGlite database with every migration run, made once per worker. */
let migratedPglite: Promise<Blob> | undefined;

const migratedPgliteData = () =>
    migratedPglite ??= (async () => {
        const pglite = collectingOnClose(await PGlite.create());
        const db = await migrated(connect(new PGliteDialect({ pglite })));
        try {
            return await pglite.dumpDataDir("none");
        } finally {
            await db.destroy();
        }
    })();

/** A SQLite database file with every migration run, read once per worker. */
let migratedSqlite: Promise<Uint8Array> | undefined;

const migratedSqliteFile = () =>
    migratedSqlite ??= (async () => {
        const raw = new DatabaseSync(":memory:");
        const db = await migrated(connect(sqliteDialect(raw)));
        const path = await Deno.makeTempFile({ suffix: ".sqlite" });
        try {
            await backup(raw, path);
            return await Deno.readFile(path);
        } finally {
            await db.destroy();
            await Deno.remove(path);
        }
    })();

/**
 * Opens a copy of the migrated file, since replaying its schema into `:memory:` would clash with
 * the shadow tables of FTS5. `node:sqlite` can't load from memory, so the file is removed once open.
 */
const copySqlite = async <DB>(): Promise<Kysely<DB>> => {
    const path = await Deno.makeTempFile({ suffix: ".sqlite" });
    try {
        await Deno.writeFile(path, await migratedSqliteFile());

        const database = new DatabaseSync(path);
        try {
            database.exec("PRAGMA journal_mode = MEMORY");
            return connect(sqliteDialect(database));
        } catch (error) {
            database.close();
            throw error;
        }
    } finally {
        await Deno.remove(path);
    }
};

/** The name of a PostgreSQL database with every migration run, made once per worker. */
let migratedPostgres: Promise<string> | undefined;

const migratedPostgresTemplate = () =>
    migratedPostgres ??= (async () => {
        const url = await createPostgresDatabase("test_template");
        const db = await migrated(connect(postgresDialect(url)));
        await db.destroy();

        return new URL(url).pathname.slice(1);
    })();

/**
 * A new database for one test, with every migration run. It is a copy of one migrated once per
 * worker, since creating and migrating each takes several times as long. PGlite and SQLite copy
 * the data in the process, PostgreSQL copies the database on the server.
 */
export const migratedTestDatabase = async <DB>(): Promise<Kysely<DB>> => {
    if (testDatabaseKind === "sqlite") return await copySqlite();

    if (testDatabaseKind !== "pglite") {
        const template = await migratedPostgresTemplate();
        return connect(postgresDialect(await createPostgresDatabase("test", template)));
    }

    const pglite = collectingOnClose(
        await PGlite.create({ loadDataDir: await migratedPgliteData() }),
    );

    return connect(new PGliteDialect({ pglite }));
};
