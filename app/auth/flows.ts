import { defineQueue } from "../jobs/define_queue.ts";
import { deleteExpiredFlows } from "./flow_queries.ts";

/** The queue that deletes flows past their expiry. */
export const oauthCleanupQueue = defineQueue({
    name: "oauth-cleanup",
    every: "hour",
    concurrency: 1,
    handler: (ctx) => deleteExpiredFlows(ctx),
});
