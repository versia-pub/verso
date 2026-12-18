/**
 * Telling the rest of Verso what a service did, so a new side effect is one subscriber rather than
 * an edit inside the service.
 * @module
 */
import type { VersoEvent } from "../events.ts";
import type { Context, EventHandler, Subscriber } from "./context.ts";

/** Gives `event` to `subscriber`'s handler for its type, if it has one. */
export const handle = async (
    ctx: Context,
    subscriber: Subscriber,
    event: VersoEvent,
): Promise<void> => {
    // `event.type` picked the handler, so it is typed for this event.
    const handler = subscriber[event.type] as EventHandler<VersoEvent["type"]> | undefined;
    await handler?.(ctx, event);
};

/**
 * Notifies each subscriber with a handler for `event`'s type, in turn. It must be inside the
 * transaction that made the change, so the jobs subscribers enqueue commit or roll back with it.
 */
export const emit = async (ctx: Context, event: VersoEvent): Promise<void> => {
    if (!ctx.db.isTransaction) throw new Error(`${event.type} was emitted outside a transaction`);

    for (const subscriber of ctx.subscribers) await handle(ctx, subscriber, event);
};
