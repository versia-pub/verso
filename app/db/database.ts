import { getLogger } from "@logtape/logtape";
import { type Dialect, Kysely, PostgresDialect, sql } from "kysely";
import { DatabaseSync } from "node:sqlite";
import pg from "pg";
import type { Config } from "../config/config.ts";
import { jsonValues } from "./json_values.ts";
import { sqliteDialect } from "./sqlite.ts";

/** Kysely on any of the dialects, set up the same way. Tests use it to open PGlite. */
export const connect = <DB>(dialect: Dialect): Kysely<DB> =>
    new Kysely({ dialect, plugins: [jsonValues] });

/** Runs a trivial query, which fails if the database doesn't answer. */
export const ping = async <DB>(db: Kysely<DB>): Promise<void> => {
    await sql`select 1`.execute(db);
};

/**
 * Opens a SQLite file so `verso serve` and `verso work` can share it: in WAL mode, readers don't
 * wait for a writer, and a writer waits up to five seconds for another instead of failing
 * immediately.
 *
 * Commits don't wait for the disk, only checkpoints do, which makes writing about four times as
 * fast. A power cut or OS crash can lose the last commits, but never corrupts the file.
 *
 * @see https://www.sqlite.org/pragma.html#pragma_synchronous
 */
const openSqlite = (path: string) => {
    const database = new DatabaseSync(path);
    database.exec("PRAGMA journal_mode = WAL");
    database.exec("PRAGMA busy_timeout = 5000");
    database.exec("PRAGMA synchronous = NORMAL");

    return database;
};

/** How a pool connects, and how long it lets queries run. */
export type PoolOptions = {
    readonly size?: number;
    readonly connectTimeoutMs?: number;
    /** How long a query may run, and a transaction may wait idle, or 0 for no limit. */
    readonly statementTimeoutMs?: number;
};

/**
 * A pool of connections to Postgres. A connection that drops while idle, such as when Postgres
 * restarts, is logged and replaced on the next query: unhandled, its error would end the process.
 */
export const postgresPool = (url: string, options: PoolOptions = {}): pg.Pool => {
    const pool = new pg.Pool({
        connectionString: url,
        max: options.size,
        connectionTimeoutMillis: options.connectTimeoutMs,
        statement_timeout: options.statementTimeoutMs || undefined,
        idle_in_transaction_session_timeout: options.statementTimeoutMs || undefined,
    });
    pool.on("error", (error) => {
        getLogger(["verso", "db"]).warn("A database connection failed: {error}", { error });
    });

    return pool;
};

/**
 * Opens the configured database. Postgres connects lazily, on the first query. Migrations can run
 * longer than any query should, so they open it without a time limit.
 */
export const openDatabase = <DB>(
    config: Config["database"],
    options: { readonly forMigrations?: boolean } = {},
): Kysely<DB> =>
    connect(
        "postgres" in config
            ? new PostgresDialect({
                pool: postgresPool(config.postgres, {
                    size: config.pool_size,
                    connectTimeoutMs: config.connect_timeout_seconds * 1000,
                    statementTimeoutMs: options.forMigrations
                        ? 0
                        : config.statement_timeout_seconds * 1000,
                }),
            })
            : sqliteDialect(openSqlite(config.sqlite)),
    );
