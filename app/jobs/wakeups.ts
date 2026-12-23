import { z } from "zod";
import type { Context } from "../kernel/context.ts";
import { type Channel, subscribe } from "../kernel/pubsub.ts";

/** Says that a queue, by its name, has new jobs. */
export const jobWakeups: Channel<string> = { name: "job-wakeups", schema: z.string() };

/**
 * Fires an event named after a queue on each {@link jobWakeups} message, so idle workers can start
 * at once instead of on their next poll. While messages can't be heard, workers only poll.
 */
export const hearJobWakeups = (ctx: Context): EventTarget & AsyncDisposable => {
    const events = new EventTarget();
    const unsubscribe = subscribe(ctx, jobWakeups, (queue) => {
        events.dispatchEvent(new Event(queue));
        return Promise.resolve();
    });

    return Object.assign(events, {
        [Symbol.asyncDispose]: () => Promise.resolve(unsubscribe()),
    });
};
