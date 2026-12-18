/**
 * The shared inbox, where remote instances send entities. It checks only what must be answered
 * immediately, and queues the rest for the inbox worker.
 * @see https://versia.pub/federation/http
 * @module
 */
import { defineRoute, type Route } from "../http/route.ts";
import { NoBody } from "../http/responses.ts";
import { recordReached } from "../instances/reachability.ts";
import { resumeGroup } from "../jobs/job_pause_queries.ts";
import type { Context } from "../kernel/context.ts";
import { deliverQueue } from "./deliver_worker.ts";
import { checkEntity, type Registry } from "./registry.ts";
import { type InboxJob, inboxQueue } from "./inbox_worker.ts";

/**
 * How long an entity counts as already received: as long as a signature is accepted, from five
 * minutes before its timestamp to five after, so a replayed request is always caught. A resendable
 * entity counts as received only when it comes with the same signature.
 */
const dedupeMs = 10 * 60_000;

/**
 * Validates an entity sent by a remote instance, signed with `signature`, and queues it for the
 * inbox worker, unless it was already received or is dropped. An instance that sends one is
 * reachable again.
 */
export const queueEntity = async (
    ctx: Context,
    registry: Registry,
    signer: string,
    body: Uint8Array<ArrayBuffer>,
    signature: string,
): Promise<void> => {
    const checked = checkEntity(registry, body);
    if (!checked) return;

    // It is up, so what is queued for it can go, and what is created from now on.
    if (await recordReached(ctx, signer)) await resumeGroup(ctx, deliverQueue.name, signer);

    const now = ctx.clock.now();
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", body));
    const job: InboxJob = {
        signer,
        body: new TextDecoder().decode(body),
    };

    await inboxQueue(registry).enqueue(ctx, job, {
        dedupeKey: `inbox:${signer}:${digest.toHex()}` +
            (checked.type.resendable ? `:${signature}` : ""),
        keepUntil: new Date(now.getTime() + dedupeMs),
        // Entities arrive in the hundreds at busy times, so workers find them by polling.
        wake: false,
    });
};

/** The shared inbox route, accepting the types in `registry`. */
export const inboxRoute = (registry: Registry): Route =>
    defineRoute({
        method: "POST",
        path: "/.versia/v0.7/inbox",
        summary: "Receive entities",
        tags: ["versia"],
        signed: true,
        responses: { 202: NoBody },
        handler: async (ctx, { signedBy, signedBody, signature }) => {
            await queueEntity(ctx, registry, signedBy, signedBody, signature);

            return { status: 202 };
        },
    });
