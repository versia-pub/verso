import { type Kysely, type SelectQueryBuilder, sql } from "kysely";
import { usesSqlite } from "./columns.ts";

/**
 * Locks the rows a query selects until the transaction ends, skipping rows that another transaction
 * has locked, so concurrent workers never pick the same row. SQLite lets one writer in at a time,
 * so it needs neither.
 */
export const skippingLocked = <DB, TB extends keyof DB, O>(
    db: Kysely<DB>,
    query: SelectQueryBuilder<DB, TB, O>,
): SelectQueryBuilder<DB, TB, O> => usesSqlite(db) ? query : query.forUpdate().skipLocked();

/**
 * Locks the rows a query selects until the transaction ends, so a transaction that deletes them
 * waits. SQLite lets one writer in at a time, and its transactions begin as writers, so it needs
 * none.
 */
export const locking = <DB, TB extends keyof DB, O>(
    db: Kysely<DB>,
    query: SelectQueryBuilder<DB, TB, O>,
): SelectQueryBuilder<DB, TB, O> => usesSqlite(db) ? query : query.forUpdate();

/**
 * Holds a lock on `key` until the transaction ends, so transactions that lock the same key run one
 * at a time. For example, one that stores a file under a key and one that removes it. SQLite lets
 * one writer in at a time, and its transactions begin as writers, so it needs none.
 */
export const lockKey = async <DB>(db: Kysely<DB>, key: string): Promise<void> => {
    if (usesSqlite(db)) return;

    await sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`.execute(db);
};
