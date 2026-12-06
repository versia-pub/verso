/**
 * Sending entities to remote Versia instances. The entity is stored once, and one fan-out job finds
 * the instances to send it to, outside the request, then queues one delivery job per instance for
 * the delivery worker, each referring to the entity.
 * @see https://versia.pub/federation/http
 * @module
 */
import type { SelectQueryBuilder } from "kysely";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { batchesOf } from "../db/batches.ts";
import { locking } from "../db/locking.ts";
import { instancesHosting } from "../accounts/account_queries.ts";
import { followerInstances } from "../graph/follows.ts";
import { allInstanceIds, reachableDomainsOf } from "../instances/instance_queries.ts";
import { type DeadPayload, enqueue, enqueueAll } from "../jobs/job_queries.ts";
import type { JobPayload, JobsTable } from "../jobs/tables.ts";
import { type Handler, PermanentFailure } from "../jobs/worker.ts";
import type { Context } from "../kernel/context.ts";
import { authorReference, byRemovedUser, bySuspendedUser } from "./authors.ts";

/** Versia's own queue, so deliveries of other protocols can't hold it up. */
export const deliverQueue = "versia-deliver";

/** The queue of fan-out jobs, which each queue an entity's deliveries. */
export const fanOutQueue = "versia-fan-out";

/** The payload of a delivery job. */
export const DeliverJob = z.union([
    z.object({
        /** The domain of the instance to send it to. */
        domain: z.string(),
        /** The entity's row in `delivery_bodies`, shared by its deliveries to every instance. */
        bodyId: z.string(),
        /** When the entity was stored, if known: jobs queued earlier lack it. */
        queuedAt: z.string().optional(),
    }),
    // Queued before bodies were stored once: the entity itself.
    z.object({ domain: z.string(), body: z.string() }),
]);
export type DeliverJob = z.infer<typeof DeliverJob>;

/** The payload of a fan-out job: where an entity is sent. */
export const FanOutJob = z.object({
    /** The entity's row in `delivery_bodies`. */
    bodyId: z.string(),
    /** Instances, by id. */
    instanceIds: z.array(z.string()),
    /** An account, whose followers' instances are sent it too, as they are when the job runs. */
    followersOf: z.string().optional(),
    /**
     * Whether the followers that account blocks, individually or by their domain, are left out, so
     * that its followers-only statuses don't reach an instance only they follow it from.
     */
    unblockedFollowers: z.boolean().optional(),
    /** Whether every instance Verso knows is sent it, as they are when the job runs. */
    everyInstance: z.boolean().optional(),
});
export type FanOutJob = z.infer<typeof FanOutJob>;

/** What a fan-out job stores once it dies: the entity, without the instances it was for. */
export const fanOutDeadPayload: DeadPayload = (payload: JobPayload): JobPayload => {
    const job = FanOutJob.safeParse(payload);
    return job.success ? { bodyId: job.data.bodyId } : {};
};

/**
 * More than are ever made: deliveries are given up on by age, after as long as the settings say (at
 * most 30 days), with at most six hours between attempts.
 */
const maxAttempts = 1000;

/** Where an entity is sent: a fan-out job's payload without its entity. */
export type Audience = Readonly<Omit<FanOutJob, "bodyId" | "instanceIds">> & {
    readonly instanceIds: readonly string[];
};

/**
 * Queues `entity` for delivery to its audience. Only the entity and one fan-out job are written
 * here, so sending costs the same however many followers are in the audience: the job finds their
 * instances, and queues the deliveries.
 */
export const queueDeliveriesTo = async (
    ctx: Context,
    entity: object,
    audience: Audience,
): Promise<void> => {
    const { instanceIds, followersOf, unblockedFollowers, everyInstance } = audience;
    if (instanceIds.length === 0 && followersOf === undefined && everyInstance !== true) return;

    // Stored once, however many instances it goes to. The ids let it be dropped if the entity, or
    // its author, is deleted before it is sent.
    const bodyId = ctx.ids();
    const { id } = entity as { id?: unknown };
    const author = authorReference(entity, ctx.urls.domain);
    await ctx.db.insertInto("delivery_bodies")
        .values({
            id: bodyId,
            body: JSON.stringify(entity),
            created_at: ctx.clock.now(),
            entity_id: typeof id === "string" ? id : null,
            author_id: author?.host === ctx.urls.domain ? author.id : null,
        })
        .execute();

    const payload: FanOutJob = { bodyId, instanceIds: [...instanceIds] };
    if (followersOf !== undefined) payload.followersOf = followersOf;
    if (unblockedFollowers === true) payload.unblockedFollowers = true;
    if (everyInstance === true) payload.everyInstance = true;
    await enqueue(ctx, { queue: fanOutQueue, payload });
};

/**
 * Drops the queued deliveries of the entity `entityId`, and of changes to it, that haven't been
 * sent. The entity is deleted, so no instance may be sent it any more. The delivery jobs left find
 * it gone and finish.
 */
export const dropDeliveriesOf = async (ctx: Context, entityId: string): Promise<void> => {
    await ctx.db.deleteFrom("delivery_bodies").where("entity_id", "=", entityId).execute();
};

/** Drops the queued deliveries of everything by the local user `accountId`, once deleted. */
export const dropDeliveriesBy = async (ctx: Context, accountId: string): Promise<void> => {
    await ctx.db.deleteFrom("delivery_bodies").where("author_id", "=", accountId).execute();
};

/**
 * Queues `entity` with {@link queueDeliveriesTo} for each instance that hosts any of the account
 * ids in `recipients`. Local accounts need nothing delivered. This is for a few accounts, like
 * those mentioned by a status; an account's followers are found through their instances instead.
 */
export const queueDeliveries = async (
    ctx: Context,
    entity: object,
    recipients: readonly string[],
): Promise<void> =>
    await queueDeliveriesTo(ctx, entity, { instanceIds: await instancesHosting(ctx, recipients) });

/**
 * The instances in an audience, by id, in order, with those of the followers it names, or every
 * instance if it says so.
 */
export const audienceInstances = async (ctx: Context, audience: Audience): Promise<string[]> => {
    if (audience.everyInstance === true) return (await allInstanceIds(ctx)).toSorted();

    const followers = audience.followersOf === undefined
        ? []
        : await followerInstances(ctx, audience.followersOf, audience.unblockedFollowers);

    return [...new Set([...audience.instanceIds, ...followers])].toSorted();
};

/**
 * The domains a fan-out job sends to: each of its instances that is a Versia instance and isn't
 * blocked. One that couldn't be reached for as long as the settings say is left out until it is
 * heard from again.
 */
const domainsOf = async (ctx: Context, job: FanOutJob) => {
    const ids = await audienceInstances(ctx, job);
    const before = new Date(ctx.clock.now().getTime() - ctx.settings.unreachableMs);

    const domains = [];
    for (const batch of batchesOf(ids)) {
        for (const domain of await reachableDomainsOf(ctx, batch, "versia", before)) {
            if (!await ctx.federation.isBlocked(ctx, domain)) domains.push(domain);
        }
    }

    return domains;
};

/**
 * Whether the entity `row` stored is by a local user suspended or removed since, and isn't a
 * Delete, nor a SubscribeReject, which answers a Subscribe, as every one must be.
 */
const withheld = async (ctx: Context, row: { body: string }) => {
    const entity: unknown = JSON.parse(row.body);
    const { type } = entity as { type?: unknown };
    if (type === "Delete" || type === "SubscribeReject") return false;

    return await bySuspendedUser(ctx, entity, ctx.urls.domain) ||
        await byRemovedUser(ctx, entity);
};

/**
 * Runs fan-out jobs: queues a delivery of the entity to each instance it goes to, grouped by
 * instance so each can be rate limited, or deletes the entity if it goes to none, or is by a
 * suspended or removed user, unless it deletes something. An entity dropped since it was queued is
 * left alone, as it was deleted. A job run again doesn't queue a delivery that is still queued, but
 * may queue one that was already sent again. The deliveries are due when the job was queued, so
 * the entities queued earlier are sent first.
 */
export const fanOutHandler: Handler = async (ctx: Context, job: JobsTable): Promise<void> => {
    const payload = FanOutJob.safeParse(job.payload);
    if (!payload.success) throw new PermanentFailure("The job isn't a fan-out job");
    const { bodyId } = payload.data;

    // Gone if its entity was deleted, so there is nothing to send.
    const row = await ctx.db.selectFrom("delivery_bodies").select(["body", "created_at"])
        .where("id", "=", bodyId).executeTakeFirst();
    if (row === undefined) return;

    const domains = await withheld(ctx, row) ? [] : await domainsOf(ctx, payload.data);

    const queuedAt = row.created_at.toISOString();

    await ctx.transaction(async (tx) => {
        // Dropped since it was read, so there is nothing to send.
        const current = await locking(
            tx.db,
            tx.db.selectFrom("delivery_bodies").select("id").where("id", "=", bodyId),
        ).executeTakeFirst();
        if (current === undefined) return;

        if (domains.length === 0) {
            await tx.db.deleteFrom("delivery_bodies").where("id", "=", bodyId).execute();
            return;
        }

        await enqueueAll(
            tx,
            domains.map((domain) => ({
                queue: deliverQueue,
                payload: { domain, bodyId, queuedAt } satisfies DeliverJob,
                runAt: job.created_at,
                maxAttempts,
                dedupeKey: `${deliverQueue}:${bodyId}:${domain}`,
                group: domain,
                // Deliveries are numerous, so workers find them by polling.
                wake: false,
            })),
        );
    });
};

/**
 * The entity a delivery job sends, and when it was queued. It is `undefined` if the entity was
 * deleted, which happens once its deliveries are given up on.
 */
export const deliveryBody = async (
    ctx: Context,
    job: DeliverJob,
    queuedAt: Date,
): Promise<{ body: string; queuedAt: Date } | undefined> => {
    if ("body" in job) return { body: job.body, queuedAt };

    const row = await ctx.db.selectFrom("delivery_bodies").select(["body", "created_at"])
        .where("id", "=", job.bodyId).executeTakeFirst();

    return row && { body: row.body, queuedAt: row.created_at };
};

/**
 * The entities queued before `before`, which is as long ago as deliveries are tried. Exported for
 * the tests of its query plan.
 */
export const expiredDeliveryBodies = (
    ctx: Context,
    before: Date,
): SelectQueryBuilder<Database, "delivery_bodies", { id: string }> =>
    ctx.db.selectFrom("delivery_bodies").select("id").where("created_at", "<=", before);

/**
 * Deletes the entities whose deliveries have all been given up on, `batchSize` at a time. Each
 * delivery is given up on as long after its entity was queued as the settings say, so none needs
 * them any more.
 */
export const deleteExpiredDeliveryBodies = async (
    ctx: Context,
    batchSize = 1000,
): Promise<void> => {
    const before = new Date(ctx.clock.now().getTime() - ctx.settings.deliveryMs);
    for (;;) {
        const deleted = await ctx.db.deleteFrom("delivery_bodies")
            .where("id", "in", expiredDeliveryBodies(ctx, before).limit(batchSize))
            .executeTakeFirst();
        if (deleted.numDeletedRows < BigInt(batchSize)) break;
    }
};
