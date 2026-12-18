import type { VersoEvent } from "../events.ts";
import type { Context, Subscriber } from "../kernel/context.ts";

/** A subscriber that records every event it is told of, and the events it recorded. */
export const recording = (): { events: VersoEvent[]; subscriber: Subscriber } => {
    const events: VersoEvent[] = [];
    const handler = (_: Context, event: VersoEvent) => Promise.resolve(void events.push(event));
    // A handler for every type, without listing them.
    const subscriber = new Proxy<Subscriber>({}, { get: () => handler });

    return { events, subscriber };
};
