import { defineQueue } from "./define_queue.ts";
import { deleteExpiredJobs } from "./job_queries.ts";

/** The queue that deletes jobs that are done with. */
export const jobsCleanupQueue = defineQueue({
    name: "jobs-cleanup",
    every: "hour",
    concurrency: 1,
    handler: (ctx) => deleteExpiredJobs(ctx),
});
