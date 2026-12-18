import { defineQueue } from "../jobs/define_queue.ts";
import { deleteEndedRateLimits } from "./rate_limit_queries.ts";

/** The queue that deletes the rate limit windows that have ended. */
export const rateLimitsCleanupQueue = defineQueue({
    name: "rate-limits-cleanup",
    every: "hour",
    concurrency: 1,
    handler: (ctx) => deleteEndedRateLimits(ctx),
});
