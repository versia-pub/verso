import { z } from "zod";
import type { Context } from "../kernel/context.ts";
import { enqueue, type NewJob } from "./job_queries.ts";
import type { Task } from "./scheduler.ts";
import type { JobPayload, JobsTable } from "./tables.ts";
import { PermanentFailure, type Queue } from "./worker.ts";

/** How a job is queued, apart from its queue and payload. */
export type JobOptions = Omit<NewJob, "queue" | "payload">;

type Definition<S extends z.ZodType<unknown, JobPayload>> = Omit<Queue, "handler"> & {
    /** The queue's name, stored in each of its jobs, so renaming it strands those queued. */
    readonly name: string;
    /** Parses each job's payload. Jobs queued by an older version must still parse. */
    readonly payload?: S;
    /** Runs one job, as {@link Queue.handler} describes, with its parsed payload. */
    readonly handler: (ctx: Context, payload: z.output<S>, job: JobsTable) => Promise<void>;
    /** Has the scheduler queue a job every minute, hour or day, with an empty payload. */
    readonly every?: Task["every"];
};

/** A queue the worker runs under `name`, and the scheduler queues `every` period if set. */
export type NamedQueue = Queue & { readonly name: string; readonly every?: Task["every"] };

/** A queue with its handler, and typed ways to queue its jobs. */
export type DefinedQueue<S extends z.ZodType<unknown, JobPayload>> = NamedQueue & {
    /** Queues a job like `enqueue` from `job_queries.ts`. */
    enqueue(ctx: Context, payload: z.input<S>, options?: JobOptions): Promise<string | undefined>;
    /** A new job, for `enqueueAll`. */
    job(payload: z.input<S>, options?: JobOptions): NewJob;
};

const empty = z.object({});

/**
 * Defines a queue whose handler gets its job's payload parsed. A payload that doesn't parse throws
 * `PermanentFailure`, since retrying can't fix it.
 */
export const defineQueue = <S extends z.ZodType<unknown, JobPayload> = typeof empty>(
    { name, payload, handler, every, ...limits }: Definition<S>,
): DefinedQueue<S> => {
    const schema = payload ?? empty;
    const job = (payload: z.input<S>, options?: JobOptions): NewJob => ({
        ...options,
        queue: name,
        payload,
    });

    return {
        ...limits,
        name,
        every,
        handler: async (ctx, row) => {
            const parsed = schema.safeParse(row.payload);
            if (!parsed.success) throw new PermanentFailure(`The job isn't a ${name} job`);

            // `S` defaults to `empty`'s type only when `payload` is left out, which TS can't see.
            await handler(ctx, parsed.data as z.output<S>, row);
        },
        enqueue: (ctx, payload, options) => enqueue(ctx, job(payload, options)),
        job,
    };
};
