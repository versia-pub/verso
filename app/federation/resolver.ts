/**
 * Resolving references to entities: those Verso has, or else fetched from the instance that hosts
 * them.
 * @see https://versia.pub/federation/http
 * @module
 */
import { getLogger } from "@logtape/logtape";
import { v0_7 } from "@versia/protocol";
import { z } from "zod";
import { HttpError } from "../kernel/errors.ts";
import { findInstanceId } from "../instances/instance_queries.ts";
import { isParked } from "../instances/reachability.ts";
import type { Budget, Context, Resolver } from "../kernel/context.ts";
import { lru } from "../kernel/lru.ts";
import { entityUrl } from "../kernel/urls.ts";
import { queueGone } from "./delete.ts";
import { checkEntity } from "./inbox.ts";
import type { EntityType, Known, Registry } from "./registry.ts";
import { BadReply, fetchSigned, Unreachable, verifyReply } from "./request.ts";

const logger = getLogger(["verso", "federation"]);

export const fetchBudget = (fetches = 20, until?: number): Budget => ({
    fetches,
    until,
    saving: 0,
});

/** Spends one fetch from `budget`, if it has one left and its deadline hasn't passed. */
export const spend = (ctx: Context, budget: Budget): boolean => {
    if (budget.fetches <= 0 || ctx.clock.now().getTime() >= (budget.until ?? Infinity)) {
        return false;
    }

    budget.fetches--;
    return true;
};

/**
 * `ctx`, with its requests to remote instances aborted when `budget`'s deadline passes, rather than
 * only preventing new ones, so one slow instance can't keep a client waiting past it.
 */
export const withDeadline = (ctx: Context, budget: Budget): Context => {
    if (budget.until === undefined) return ctx;

    const left = AbortSignal.timeout(Math.max(budget.until - ctx.clock.now().getTime(), 0));
    return { ...ctx, signal: ctx.signal ? AbortSignal.any([ctx.signal, left]) : left };
};

/** An entity that couldn't be fetched, or wasn't what was requested. */
export class ResolveFailed extends Error {
    override readonly name = "ResolveFailed";
}

/**
 * Whether `error` is a remote instance failing Verso: unreachable, too slow, or responding with
 * something Verso can't use.
 */
export const isRemoteFailure = (error: unknown): boolean =>
    error instanceof ResolveFailed ||
    error instanceof BadReply ||
    error instanceof Unreachable;

export type ResolverOptions = {
    /** How long a fetched entity is used before it is fetched again. Defaults to a day. */
    readonly maxAgeMs?: number;
    /** How long an entity that its instance says is gone counts as missing. Defaults to an hour. */
    readonly missingMs?: number;
    /** How many missing entities to remember. */
    readonly capacity?: number;
    /**
     * How many fetches one process makes from each instance in a window, so that what others send
     * can't make Verso flood one. Fetches over the limit are made later, if requested again.
     * Defaults to 600 in 5 minutes.
     */
    readonly fetchLimit?: { readonly limit: number; readonly windowMs: number };
};

const Identified = z.object({ id: z.string() });

/** A resolver for the types in `registry`. Create one per process, and share it. */
export const createResolver = (registry: Registry, options: ResolverOptions = {}): Resolver => {
    const defaultMaxAgeMs = options.maxAgeMs ?? 24 * 60 * 60_000;
    const missingMs = options.missingMs ?? 60 * 60_000;

    /** When each missing entity may be fetched again. */
    const missing = lru<string, number>(options.capacity ?? 10_000);
    /** Fetches in progress, so resolves arriving together fetch once. */
    const fetching = new Map<string, Promise<string | undefined>>();

    const { limit, windowMs } = options.fetchLimit ?? { limit: 600, windowMs: 5 * 60_000 };
    /**
     * How many fetches were sent to each instance in its current window, and when that window
     * began.
     */
    const fetched = lru<string, { start: number; count: number }>(options.capacity ?? 10_000);

    /**
     * Counts a fetch from `host`, unless as many as are allowed in this window were already sent to
     * it.
     */
    const mayFetch = (host: string, now: number) => {
        const window = fetched.get(host);
        if (window === undefined || now - window.start >= windowMs) {
            fetched.set(host, { start: now, count: 1 });
            return true;
        }
        if (window.count >= limit) return false;

        window.count++;
        return true;
    };

    /**
     * Fetches the entity and saves it, returning its id, or `undefined` if it is gone. `known` is
     * the copy Verso has. A signed `410 Gone` for it queues its deletion, but a 404 never does.
     * @see https://dev.versia.pub/entities/delete.md#fetching-deleted-entities
     */
    const fetchEntity = async (
        ctx: Context,
        type: EntityType,
        reference: v0_7.Reference,
        known: Known | undefined,
        key: string,
        budget: Budget,
    ) => {
        const { host, id } = reference;
        // An instance that can't be reached now is left alone, as deliveries leave it.
        if (await isParked(ctx, host)) throw new ResolveFailed(`${host} can't be reached now`);

        const url = entityUrl(host, type.type, id);
        const reply = await fetchSigned(withDeadline(ctx, budget), url);

        if (reply.status === 404 || reply.status === 410) {
            if (
                reply.status === 410 && known && type.deleteRemote &&
                await verifyReply(withDeadline(ctx, budget), "GET", url, reply)
            ) {
                await queueGone(ctx, { domain: host, type: type.type, id });
            }
            missing.set(key, ctx.clock.now().getTime() + missingMs);
            return undefined;
        }
        if (reply.status < 200 || reply.status > 299) {
            throw new ResolveFailed(`${host} answered ${reply.status} for ${type.type} ${id}`);
        }

        let checked: ReturnType<typeof checkEntity>;
        try {
            checked = checkEntity(registry, reply.body);
        } catch (error) {
            if (!(error instanceof HttpError)) throw error;
            throw new ResolveFailed(`${host} sent an invalid ${type.type}: ${error.message}`);
        }

        // An instance asked for one entity mustn't be able to respond with another, and so
        // overwrite it.
        const entityId = Identified.safeParse(checked?.entity).data?.id;
        if (checked?.type !== type || entityId !== id) {
            throw new ResolveFailed(`${host} didn't send the ${type.type} ${id} it was asked for`);
        }
        const { entity } = checked;
        if (type.authority(entity, host) !== host) {
            throw new ResolveFailed(`${host} may not send the ${type.type} ${id}`);
        }

        // Its row was created when its key was fetched, to validate the response's signature.
        const instanceId = await findInstanceId(ctx, host);
        if (instanceId === undefined) throw new ResolveFailed(`${host} isn't a known instance`);

        const sender = { domain: host, instanceId, fetched: true, backfill: budget.backfill };

        budget.saving++;
        try {
            await type.prepare?.(ctx, entity, sender, budget);
        } finally {
            budget.saving--;
        }
        await ctx.transaction((tx) => type.receive(tx, entity, sender));

        return (await type.known?.(ctx, reference))?.id;
    };

    return async (ctx, reference, typeName, budget = fetchBudget(), maxAgeMs = defaultMaxAgeMs) => {
        const type = registry.types.get(typeName);
        if (!type?.known) throw new Error(`A ${typeName} can't be resolved`);

        const known = await type.known(ctx, reference);
        if (reference.host === ctx.urls.domain) return known?.id;

        const now = ctx.clock.now().getTime();
        if (known?.fetchedAt && now - known.fetchedAt.getTime() < maxAgeMs) return known.id;

        // Blocks go by domain, so a host with a port, or an address, could get around them.
        if (v0_7.canonicalizeDomain(reference.host) !== reference.host) return undefined;
        if (await ctx.federation.isBlocked(ctx, reference.host)) return undefined;

        const key = `${type.type} ${reference.host} ${reference.id}`;
        if ((missing.get(key) ?? 0) > now) return undefined;

        let pending = fetching.get(key);

        // While a fetched entity resolves what it refers to, it can't wait for a fetch in progress:
        // that fetch may be waiting for it, as when two statuses reply to each other.
        if (pending && budget.saving > 0) return known?.id;

        if (!pending) {
            if (!mayFetch(reference.host, now) || !spend(ctx, budget)) return known?.id;

            pending = fetchEntity(ctx, type, reference, known, key, budget).finally(() =>
                fetching.delete(key)
            );
            fetching.set(key, pending);
        }

        try {
            return await pending;
        } catch (error) {
            if (!known) throw error;

            logger.warn("Using the {type} {id} Verso has, since fetching it failed: {error}", {
                type: type.type,
                id: known.id,
                error,
            });
            return known.id;
        }
    };
};
