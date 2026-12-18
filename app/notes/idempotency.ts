import { ServiceUnavailable } from "../kernel/errors.ts";
import { defineQueue } from "../jobs/define_queue.ts";
import type { Context } from "../kernel/context.ts";
import {
    deleteKeysBefore,
    deleteStaleKey,
    deleteUnfinishedKey,
    findKey,
    insertKey,
    setKeyTarget,
    type Target,
} from "./idempotency_queries.ts";

/** How long a key is remembered: Mastodon's 3600 seconds. */
const keptMs = 3_600_000;

/** How long an unfinished claim blocks repeats, so one left by a crash doesn't block for an hour. */
const abandonedMs = 300_000;

export type { Target };

/** What an earlier request with the same key did. */
export type Earlier =
    | { readonly kind: "running" }
    | { readonly kind: "note"; readonly id: string }
    | { readonly kind: "scheduled"; readonly id: string };

/**
 * A claim of a key, made at `claimedAt`: `earlier` is set unless the request owns it. A claim that
 * was abandoned and replaced can't record onto or release its replacement.
 */
export type Claim = { readonly key: string; readonly claimedAt: Date; readonly earlier?: Earlier };

/** The key stored for a header's value, which can be any length. */
const keyOf = async (header: string): Promise<string> =>
    new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(header))).toHex();

/**
 * Claims the `Idempotency-Key` `header` for `accountId`. If an earlier request holds it, the claim
 * says what it did, or that it is still running. Expired keys, and unfinished ones left for
 * 5 minutes, are replaced. The request that owns a claim must {@link record} or {@link release} it.
 */
export const claim = (ctx: Context, accountId: string, header: string): Promise<Claim> =>
    ctx.transaction(async (tx) => {
        const key = await keyOf(header);
        const claimedAt = tx.clock.now();
        const now = claimedAt.getTime();
        await deleteStaleKey(
            tx,
            accountId,
            key,
            new Date(now - keptMs),
            new Date(now - abandonedMs),
        );
        if (await insertKey(tx, accountId, key, claimedAt)) return { key, claimedAt };

        // A row gone since the insert means another request is cleaning up or finishing.
        const row = await findKey(tx, accountId, key);
        if (row?.note_id) return { key, claimedAt, earlier: { kind: "note", id: row.note_id } };
        if (row?.scheduled_note_id) {
            return { key, claimedAt, earlier: { kind: "scheduled", id: row.scheduled_note_id } };
        }

        return { key, claimedAt, earlier: { kind: "running" } };
    });

/**
 * Records what `claim` posted. Call it in the transaction that posted it, so both commit together.
 * Throws {@link ServiceUnavailable} if the claim was abandoned and replaced, so the post rolls back.
 */
export const record = async (
    tx: Context,
    accountId: string,
    claim: Claim,
    target: Target,
): Promise<void> => {
    if (!await setKeyTarget(tx, accountId, claim.key, claim.claimedAt, target)) {
        throw new ServiceUnavailable();
    }
};

/** Gives up the unfinished `claim`, because the request failed, so a retry can post. */
export const release = (ctx: Context, accountId: string, claim: Claim): Promise<void> =>
    deleteUnfinishedKey(ctx, accountId, claim.key, claim.claimedAt);

/** Deletes the keys that are no longer remembered. */
export const deleteExpiredIdempotencyKeys = (ctx: Context): Promise<void> =>
    deleteKeysBefore(ctx, new Date(ctx.clock.now().getTime() - keptMs));

/** The queue that deletes idempotency keys that are no longer remembered. */
export const idempotencyKeysCleanupQueue = defineQueue({
    name: "idempotency-keys-cleanup",
    every: "hour",
    concurrency: 1,
    handler: (ctx) => deleteExpiredIdempotencyKeys(ctx),
});
