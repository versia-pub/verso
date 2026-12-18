/**
 * The inbox worker, which applies what remote instances sent, once the inbox has queued it.
 * @module
 */
import { getLogger } from "@logtape/logtape";
import { z } from "zod";
import { HttpError } from "../kernel/errors.ts";
import { findInstanceId } from "../instances/instance_queries.ts";
import type { DeadPayload } from "../jobs/job_queries.ts";
import type { JobPayload } from "../jobs/tables.ts";
import { type DefinedQueue, defineQueue } from "../jobs/define_queue.ts";
import { PermanentFailure } from "../jobs/worker.ts";
import type { Context } from "../kernel/context.ts";
import { bySuspendedUser } from "./authors.ts";
import { queueMessage } from "./messaging.ts";
import { checkEntity, type Registry } from "./registry.ts";
import { fetchBudget } from "./resolver.ts";

const logger = getLogger(["verso", "federation"]);

/** The payload of an inbox job: an entity as it arrived, for the inbox worker. */
export const InboxJob = z.object({
    /** The domain of the instance that sent it. */
    signer: z.string(),
    /** The body exactly as signed, already validated against its type's schema. */
    body: z.string(),
});
export type InboxJob = z.output<typeof InboxJob>;

/**
 * How long a job may spend fetching what an entity refers to. The fetch in progress when it runs
 * out may take a minute more, for the entity and the metadata to validate its signature, so the job
 * still ends well within its five-minute lease.
 */
const prepareMs = 2 * 60_000;

const Named = z.object({ type: z.string(), id: z.string().optional() });

/** Describes an entity for a message: its type, and its id if it has one. */
const describe = (body: string) => {
    let parsed: ReturnType<typeof Named.safeParse>;
    try {
        parsed = Named.safeParse(JSON.parse(body));
    } catch {
        return "entity";
    }
    if (!parsed.success) return "entity";

    return parsed.data.id === undefined
        ? parsed.data.type
        : `${parsed.data.type} ${parsed.data.id}`;
};

/**
 * What an inbox job stores once it dies: who sent what, without the entity, which can be large, so
 * an instance can't fill the database with what Verso rejects.
 */
export const inboxDeadPayload: DeadPayload = (payload: JobPayload): JobPayload => {
    const job = InboxJob.safeParse(payload);
    return job.success ? { signer: job.data.signer, entity: describe(job.data.body) } : {};
};

/**
 * Runs inbox jobs: validates each entity again, in case Verso changed since it was queued, checks
 * that the instance that sent it is allowed to, and applies it. One from an instance blocked since
 * is dropped. An entity that is invalid or sent by the wrong instance is given up on, and its
 * sender is told why if it accepts instance messages; any other failure, like a database error, is
 * retried.
 */
const inbox = async (ctx: Context, registry: Registry, payload: InboxJob): Promise<void> => {
    const { signer, body } = payload;

    if (await ctx.federation.isBlocked(ctx, signer)) {
        logger.info("Dropping what {signer} sent, since it is now blocked", { signer });
        return;
    }

    try {
        await apply(ctx, registry, signer, body);
    } catch (error) {
        if (!(error instanceof PermanentFailure)) throw error;

        const text = `${ctx.urls.domain} gave up on the ${
            describe(body)
        } you sent its inbox: ${error.message}`;
        await queueMessage(ctx, signer, text);
        throw error;
    }
};

/**
 * What a suspended user's instance may still send, as on Mastodon: deletions, profile changes, and
 * ending follows.
 */
const fromSuspended = new Set(["Delete", "User", "Unsubscribe", "SubscribeReject"]);

/** Validates the entity `signer` sent, and applies it, unless it is by a suspended user. */
const apply = async (ctx: Context, registry: Registry, signer: string, body: string) => {
    let checked: ReturnType<typeof checkEntity>;
    try {
        checked = checkEntity(registry, new TextEncoder().encode(body));
    } catch (error) {
        if (!(error instanceof HttpError)) throw error;
        throw new PermanentFailure(`The entity isn't valid any more: ${error.message}`);
    }
    if (!checked) return;

    const { type, entity } = checked;
    const authority = type.authority(entity, signer);
    if (authority !== signer) {
        throw new PermanentFailure(
            `${signer} may not send this ${type.type}, which only ${authority ?? "nobody"} may`,
        );
    }

    if (!fromSuspended.has(type.type) && await bySuspendedUser(ctx, entity, signer)) {
        logger.info("Dropping the {type} {signer} sent, since its author is suspended", {
            type: type.type,
            signer,
        });
        return;
    }

    // Its row was created when its key was fetched, to validate the signature.
    const instanceId = await findInstanceId(ctx, signer);
    if (instanceId === undefined) throw new Error(`${signer} isn't a known instance`);

    const sender = { domain: signer, instanceId, fetched: false };
    await type.prepare?.(
        ctx,
        entity,
        sender,
        fetchBudget(20, ctx.clock.now().getTime() + prepareMs),
    );
    await ctx.transaction((tx) => type.receive(tx, entity, sender));
};

/** The queue of inbox jobs, for the types in `registry`. */
export const inboxQueue = (registry: Registry): DefinedQueue<typeof InboxJob> =>
    defineQueue({
        name: "inbox",
        payload: InboxJob,
        concurrency: 4,
        deadPayload: inboxDeadPayload,
        handler: (ctx, payload) => inbox(ctx, registry, payload),
    });
