/**
 * Fetching the metadata of the instances Verso has keys for at least every 24 hours, so a key an
 * instance replaced stops being accepted even if no signature fails to verify.
 * @module
 */
import { z } from "zod";
import { defineQueue } from "../jobs/define_queue.ts";
import { enqueueAll } from "../jobs/job_queries.ts";
import type { Context } from "../kernel/context.ts";
import { markMetadataFailed, staleKeyDomains } from "./instance_queries.ts";
import { refetchMetadata } from "./remote_keys.ts";

/**
 * How old a stored key may get before the instance's metadata is fetched again. Versia says a
 * verifier should do so at least this often.
 * @see https://dev.versia.pub/signatures.md#key-rotation
 */
const maxKeyAgeMs = 24 * 3_600_000;

const RefreshJob = z.object({ domain: z.string() });

/**
 * Queues a fetch for each instance whose key was last fetched more than 24 hours ago, unless its
 * last fetch failed within 24 hours.
 */
export const startMetadataRefresh = async (ctx: Context): Promise<void> => {
    const domains = await staleKeyDomains(ctx, new Date(ctx.clock.now().getTime() - maxKeyAgeMs));

    await enqueueAll(
        ctx,
        domains.map((domain) =>
            metadataRefreshQueue.job({ domain }, {
                group: domain,
                dedupeKey: `${metadataRefreshQueue.name}:${domain}`,
                maxAttempts: 1,
            })
        ),
    );
};

/** Starts {@link metadataRefreshQueue}'s work each hour. */
export const metadataRefreshStartQueue = defineQueue({
    name: "instance-metadata-refresh-start",
    every: "hour",
    concurrency: 1,
    handler: (ctx) => startMetadataRefresh(ctx),
});

/**
 * Fetches the metadata of one instance again, unless the instance is blocked. A failed fetch isn't
 * retried here. It's marked, so the sweeps skip the instance for 24 hours.
 */
export const metadataRefreshQueue = defineQueue({
    name: "instance-metadata-refresh",
    payload: RefreshJob,
    // By the instance.
    concurrency: 4,
    perGroup: 1,
    handler: async (ctx, { domain }) => {
        if (await ctx.federation.isBlocked(ctx, domain)) return;

        if (!await refetchMetadata(ctx, domain)) {
            await markMetadataFailed(ctx, domain, ctx.clock.now());
        }
    },
});
