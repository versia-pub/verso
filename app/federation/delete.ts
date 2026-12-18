/**
 * Delete, which a remote instance sends when one of its entities is gone, for any type that can be
 * deleted.
 * @see https://versia.pub/entities/delete
 * @module
 */
import { getLogger } from "@logtape/logtape";
import { v0_7 } from "@versia/protocol";
import { z } from "zod";
import { findInstanceId } from "../instances/instance_queries.ts";
import { type DefinedQueue, defineQueue } from "../jobs/define_queue.ts";
import { PermanentFailure } from "../jobs/worker.ts";
import type { Context } from "../kernel/context.ts";
import type { EntityType, Registry, Sender } from "./registry.ts";

const logger = getLogger(["verso", "federation"]);

const GoneJob = z.object({ domain: z.string(), type: z.string(), id: z.string() });
type GoneJob = z.infer<typeof GoneJob>;

/** Queues the deletion of the `type` `id` on `domain`, unless it is already queued. */
export const queueGone = async (
    ctx: Context,
    registry: Registry,
    job: GoneJob,
): Promise<void> => {
    const queue = goneQueue(registry);
    await queue.enqueue(ctx, job, {
        dedupeKey: `${queue.name}:${job.domain}:${job.type}:${job.id}`,
    });
};

/** Whether Verso has the entity `id` from `sender` as `type`. */
const holds = async (ctx: Context, type: EntityType, id: string, sender: Sender) =>
    await type.hasRemote?.(ctx, id, sender) ?? false;

/** Runs the work of deleting `id`, if `type` holds it, that is too large for a transaction. */
const prepareHeld = async (ctx: Context, type: EntityType, id: string, sender: Sender) => {
    if (await holds(ctx, type, id, sender)) await type.prepareDelete?.(ctx, id, sender);
};

/** Deletes `id`, if `type` holds it, and returns whether it did. Run it in a transaction. */
const deleteHeld = async (ctx: Context, type: EntityType, id: string, sender: Sender) => {
    if (!await holds(ctx, type, id, sender)) return false;

    await type.deleteRemote?.(ctx, id, sender);
    return true;
};

/**
 * Runs gone jobs, for the types in `registry`. It drops a job whose domain is now blocked.
 */
const gone = async (ctx: Context, registry: Registry, payload: GoneJob): Promise<void> => {
    const { domain, type: typeName, id } = payload;

    if (await ctx.federation.isBlocked(ctx, domain)) {
        logger.info("Not deleting the {type} {id}, since {domain} is now blocked", {
            type: typeName,
            id,
            domain,
        });
        return;
    }

    const type = registry.types.get(typeName);
    if (!type?.deleteRemote) throw new PermanentFailure(`A ${typeName} can't be deleted`);

    const instanceId = await findInstanceId(ctx, domain);
    if (instanceId === undefined) throw new PermanentFailure(`${domain} isn't a known instance`);

    const sender = { domain, instanceId, fetched: false };
    await prepareHeld(ctx, type, id, sender);
    await ctx.transaction((tx) => deleteHeld(tx, type, id, sender));
};

/** Deletes an entity its instance answered `410 Gone` for, as a received Delete would. */
export const goneQueue = (registry: Registry): DefinedQueue<typeof GoneJob> =>
    defineQueue({
        name: "versia-gone",
        payload: GoneJob,
        concurrency: 2,
        handler: (ctx, payload) => gone(ctx, registry, payload),
    });

/**
 * Deletes for the entities of `types`. A Delete is sent by its author's instance, or by the
 * instance that signed it if it names no author, and only deletes an entity that instance hosts.
 * Anything too large to delete in one transaction is deleted first, by the type's `prepareDelete`.
 * A Delete whose `deleted_type` isn't the type Verso stores the entity as deletes nothing.
 * @see https://versia.pub/entities/delete
 */
export const deleteType = (types: readonly EntityType[]): EntityType<v0_7.Delete> => {
    const byName = new Map(types.map((type) => [type.type, type]));

    return {
        type: "Delete",
        schema: v0_7.Delete,
        authority: (entity, origin) =>
            entity.author ? v0_7.parseReference(entity.author)?.host : origin,
        prepare: async (ctx, entity, sender) => {
            const target = v0_7.parseReference(entity.deleted);
            if (target?.host !== sender.domain) return;

            const type = byName.get(entity.deleted_type);
            // A mismatched Delete is dropped in `receive`, so it mustn't delete anything here.
            if (type) await prepareHeld(ctx, type, target.id, sender);
        },
        receive: async (ctx, entity, sender) => {
            const target = v0_7.parseReference(entity.deleted);
            if (target?.host !== sender.domain) {
                throw new PermanentFailure(`${sender.domain} may not delete ${entity.deleted}`);
            }

            const type = byName.get(entity.deleted_type);
            if (!type?.deleteRemote) {
                throw new PermanentFailure(`A ${entity.deleted_type} can't be deleted`);
            }

            if (await deleteHeld(ctx, type, target.id, sender)) return;

            // Ids are unique per instance, so another type holding it means it was named wrongly.
            for (const other of types) {
                if (
                    other !== type && other.deleteRemote &&
                    await holds(ctx, other, target.id, sender)
                ) {
                    throw new PermanentFailure(
                        `${entity.deleted} is a ${other.type}, not a ${entity.deleted_type}`,
                    );
                }
            }
        },
    };
};
