/**
 * The delivery worker, which sends queued entities to remote instances' inboxes.
 * @see https://versia.pub/federation/http
 * @module
 */
import { getLogger } from "@logtape/logtape";
import { z } from "zod";
import { parkedUntil, recordReached, recordUnreachable } from "../instances/reachability.ts";
import { defineQueue } from "../jobs/define_queue.ts";
import type { DeadPayload } from "../jobs/job_queries.ts";
import { postponeGroup, resumeGroup } from "../jobs/job_pause_queries.ts";
import type { JobPayload } from "../jobs/tables.ts";
import { PermanentFailure, RetryAt } from "../jobs/worker.ts";
import type { Context } from "../kernel/context.ts";
import { versiaUrl } from "../kernel/urls.ts";
import { selectDeliveryBody } from "./delivery_body_queries.ts";
import { type FederationReply, sendSigned, Unreachable, verifyReply } from "./request.ts";

const logger = getLogger(["verso", "federation"]);

/** The payload of a delivery job. */
export const DeliverJob = z.object({
    /** The domain of the instance to send it to. */
    domain: z.string(),
    /** The entity's row in `delivery_bodies`, shared by its deliveries to every instance. */
    bodyId: z.string(),
    /** When the entity was stored. The delivery is given up on by its age. */
    queuedAt: z.iso.datetime(),
});
export type DeliverJob = z.infer<typeof DeliverJob>;
/** When `Retry-After` says to retry, in seconds or as a date, if present. */
export const retryAfter = (headers: Headers, now: Date): Date | undefined => {
    const value = headers.get("retry-after");
    if (!value) return undefined;

    if (/^\d+$/.test(value)) return new Date(now.getTime() + Number(value) * 1000);

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? undefined : date;
};

/** What a delivery stores once it dies: the instance it was for, without the entity. */
export const deliverDeadPayload: DeadPayload = (payload: JobPayload): JobPayload => {
    const job = DeliverJob.safeParse(payload);
    return job.success ? { domain: job.data.domain } : {};
};

/**
 * Runs delivery jobs: signs each entity and posts it to the instance's inbox. A 2xx counts as
 * delivered only if the instance signed it, and one it didn't is retried. If the instance rejects
 * the entity with a 4xx other than 401, 408 and 429, the delivery is given up on. Any other failure
 * is retried, for as long as the settings say, at the time the instance asks for in `Retry-After`,
 * if it does. A delivery to an instance blocked since is dropped. An instance that asks to wait
 * isn't sent any delivery until then, and nor is one that couldn't be reached too often in a row,
 * except for an occasional probe.
 *
 * How the pausing works, from the start:
 * 1. An instance that fails (`Unreachable` or a 5xx or 408 reply) is counted by
 *    `recordUnreachable`, which parks it after enough failures in a row (`reachability.ts`). While
 *    the park lasts, `parkedUntil` tells every delivery of the instance to wait. Once it is over,
 *    one delivery gets through as a probe while the others wait a minute.
 * 2. `postponeGroup` writes the instance's pause to `job_pauses` (`job_pause_queries.ts`), keyed by
 *    this queue and the domain, which is each delivery's group. The pause comes from the park and
 *    from `Retry-After`.
 * 3. `postponeGroup` also makes the instance's waiting deliveries due when the pause ends, and
 *    `enqueue` does the same for new ones, so claims don't read them meanwhile. `claim` skips any
 *    of the group's jobs due before then all the same, so its deliveries aren't leased at all. A
 *    delivery already leased, and so not skipped, does the same as the probe: `parkedUntil` makes
 *    it throw `RetryAt`, which only moves its own `run_at`.
 * 4. Any reply but a server failure is `recordReached`: if the instance had been failing or parked,
 *    `resumeGroup` deletes the pause and makes the waiting deliveries due now. Otherwise the pause
 *    just ends at its time, and the deliveries are claimed again.
 */
const deliver = async (ctx: Context, payload: DeliverJob): Promise<void> => {
    const { domain, bodyId, queuedAt } = payload;

    if (await ctx.federation.isBlocked(ctx, domain)) {
        logger.info("Dropping a delivery to {domain}, since it is now blocked", { domain });
        return;
    }

    const tried = `${ctx.settings.deliveryMs / 3_600_000} hours`;
    const now = ctx.clock.now();
    const giveUpAt = new Date(Date.parse(queuedAt) + ctx.settings.deliveryMs);
    if (now >= giveUpAt) throw new PermanentFailure(`${domain} couldn't be reached in ${tried}`);

    const entity = await selectDeliveryBody(ctx, bodyId);
    if (!entity) {
        logger.info("Dropping a delivery to {domain}, since its entity was deleted", { domain });
        return;
    }
    const parked = await parkedUntil(ctx, domain);
    if (parked) {
        await postponeGroup(ctx, deliverQueue.name, domain, parked);
        throw new RetryAt(parked, `${domain} can't be reached, so it is left alone for now`);
    }

    /** Records the failure, and parks every delivery to the instance if it is now parked. */
    const unreachable = async () => {
        const until = await recordUnreachable(ctx, domain);
        if (until) await postponeGroup(ctx, deliverQueue.name, domain, until);
    };

    const url = versiaUrl(domain, "/inbox");
    let reply: FederationReply;
    try {
        reply = await sendSigned(ctx, "POST", url, new TextEncoder().encode(entity.body));
    } catch (error) {
        if (error instanceof Unreachable) await unreachable();
        throw error;
    }
    const { status } = reply;

    // Any response other than a server failure shows the instance is up, so its deliveries can go.
    if (status >= 500 || status === 408) await unreachable();
    else if (await recordReached(ctx, domain)) await resumeGroup(ctx, deliverQueue.name, domain);

    const delivered = status >= 200 && status <= 299 && await verifyReply(ctx, "POST", url, reply);
    if (delivered) return;

    // A 401 can be temporary, as after a key rotation, so it is retried.
    if (status >= 400 && status <= 499 && status !== 401 && status !== 408 && status !== 429) {
        throw new PermanentFailure(`${domain} refused the delivery (${status})`);
    }

    // Every other reply is retried, when the instance says if it does.
    const runAt = retryAfter(reply.headers, now);
    if (runAt && runAt >= giveUpAt) {
        throw new PermanentFailure(`${domain} asked to wait past ${tried}`);
    }
    if (runAt && runAt > now) {
        await postponeGroup(ctx, deliverQueue.name, domain, runAt);
        throw new RetryAt(runAt, `${domain} asked to wait (${status})`);
    }

    throw new Error(
        status >= 200 && status <= 299
            ? `${domain} answered ${status} without signing it`
            : `${domain} answered ${status}`,
    );
};

/** Versia's own queue, so deliveries of other protocols can't hold it up. */
export const deliverQueue = defineQueue({
    name: "versia-deliver",
    payload: DeliverJob,
    concurrency: 8,
    perGroup: 2,
    deadPayload: deliverDeadPayload,
    handler: deliver,
});
