/**
 * Every kind of Versia entity Verso supports, core or from an extension. The federation engine
 * reads each one's descriptor, so adding an entity type means adding a descriptor, and nothing else
 * here.
 * @module
 */
import { v0_7 } from "@versia/protocol";
import { z } from "zod";
import { BadRequest, Gone, NotFound, ValidationFailed } from "../kernel/errors.ts";
import { defineRoute, type Route } from "../http/route.ts";
import { versiaJson } from "../http/responses.ts";
import type { Budget, Context } from "../kernel/context.ts";
import { bySuspendedUser } from "./authors.ts";
import { isDeleted } from "./tombstones.ts";

/**
 * Which page of a collection to return: from `offset`, at most `limit` items. Limits from 1 to 40
 * must work, so other values are clamped to that range, and a missing one defaults to the maximum.
 * @see https://versia.pub/federation/endpoints
 */
export const CollectionPage = z.object({
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().optional()
        .transform((limit) => Math.max(1, Math.min(limit ?? 40, 40))),
});
export type CollectionPage = z.output<typeof CollectionPage>;

/**
 * A page of a collection with the user it belongs to. `author` is checked for suspension and isn't
 * sent, since v0.7 collections have none.
 */
export type OwnedCollectionPage = (v0_7.Collection | v0_7.ReferenceCollection) & {
    readonly author: string;
};

/**
 * A page of one of a local entity's collections, as `requester` may see it, or `undefined` if there
 * is no such local entity.
 */
export type CollectionProvider = (
    ctx: Context,
    id: string,
    page: CollectionPage,
    requester: string,
) => Promise<OwnedCollectionPage | undefined>;

/** An entity Verso has: its local id, and when it was last fetched, or `null` if it is local. */
export type Known = { readonly id: string; readonly fetchedAt: Date | null };

/** The instance an entity came from. */
export type Sender = {
    readonly domain: string;
    /** In `instances`. */
    readonly instanceId: string;
    /** Whether Verso fetched the entity, rather than the instance sending it unsolicited. */
    readonly fetched: boolean;
    /** Whether Verso fetched it to backfill a thread. */
    readonly backfill?: boolean;
};

/**
 * What the federation engine needs to know about one entity type. Its functions are methods, so a
 * type for one kind of entity fits where any kind is expected.
 */
export type EntityType<T = unknown> = {
    /** Like `User`, or `pub.versia:likes/Like` for an extension's type. */
    readonly type: string;
    /** The extension that defines it, like `pub.versia:likes`, or none for core types. */
    readonly extension?: string;
    readonly schema: z.ZodType<T>;
    /**
     * Whether the same entity may be sent again on purpose, like a user whose profile changed
     * back to what it was. It then counts as already received only when the same signed request is
     * sent again, which is a replay; otherwise whenever the same body is, as a delivery that is
     * tried again is signed again.
     */
    readonly resendable?: boolean;
    /**
     * The domain of the only instance that may send the entity: its author's, or for an entity with
     * no author, the one it came from, `origin`. `undefined` if it names none.
     */
    authority(entity: T, origin: string): string | undefined;
    /**
     * Fetches what the entity refers to that Verso may not have yet, like its author, before
     * `receive` runs and outside its transaction, so the transaction isn't held open while remote
     * instances respond. Fetches count against `budget`. `receive` then only looks them up.
     */
    prepare?(ctx: Context, entity: T, sender: Sender, budget: Budget): Promise<void>;
    /**
     * Applies an entity sent by `sender`, in a transaction. It may run more than once for the same
     * entity, so it must be idempotent. It throws `PermanentFailure` for an entity it can't apply.
     */
    receive(ctx: Context, entity: T, sender: Sender): Promise<void>;
    /**
     * Deletes the entity with this id on `sender`, which a Delete said is gone, if Verso has it.
     * Types without it can't be deleted.
     */
    deleteRemote?(ctx: Context, id: string, sender: Sender): Promise<void>;
    /**
     * Whether Verso has the entity with this id from `sender`, as this type. A Delete naming another
     * type for it is dropped. Every type with `deleteRemote` needs it, or nothing is deleted.
     */
    hasRemote?(ctx: Context, id: string, sender: Sender): Promise<boolean>;
    /**
     * Runs before `deleteRemote`, outside its transaction, for work too large for one transaction,
     * like removing all of a user's statuses. It may run more than once.
     */
    prepareDelete?(ctx: Context, id: string, sender: Sender): Promise<void>;
    /**
     * The entity `reference` points at, local or remote, if Verso has it. Types without it can't be
     * resolved.
     */
    known?(ctx: Context, reference: v0_7.Reference): Promise<Known | undefined>;
    /**
     * The local entity with this id, if `requester`, a remote instance, may see it, or `undefined`
     * if there is none or it may not. Types without it can't be fetched.
     */
    readonly find?: (ctx: Context, id: string, requester: string) => Promise<T | undefined>;
    /** Its collections, by name. */
    readonly collections?: Readonly<Record<string, CollectionProvider>>;
};

/** Every entity type, by type name. */
export type Registry = {
    readonly types: ReadonlyMap<string, EntityType>;
    /**
     * The extensions the types come from, plus those that add no types, sorted, for
     * `compatibility.extensions`.
     */
    readonly extensions: readonly string[];
};

/**
 * A registry of `types`. `otherExtensions` are the extensions Verso supports that add no types,
 * like `pub.versia:custom_emojis`, which adds fields to entities.
 */
export const createRegistry = (
    types: readonly EntityType[],
    otherExtensions: readonly string[] = [],
): Registry => {
    const byName = new Map<string, EntityType>();

    for (const type of types) {
        if (byName.has(type.type)) throw new Error(`${type.type} is registered twice`);
        byName.set(type.type, type);
    }

    const extensions = new Set([
        ...types.flatMap((type) => type.extension ?? []),
        ...otherExtensions,
    ]);

    return { types: byName, extensions: [...extensions].toSorted() };
};

/**
 * The routes where remote instances fetch one type's entities and their collections. Those of
 * suspended users aren't found. One that was deleted answers `410 Gone`, as do its collections.
 * @see https://versia.pub/entities/delete
 */
const routesOf = (type: EntityType): Route[] => {
    const { find, collections } = type;
    // Type and collection names are in the path as they are, like `pub.versia:likes/Like`. A `:`
    // that isn't at the start of a segment is not a parameter in Hono.
    const path = `/.versia/v0.7/entities/${type.type}/:id`;
    const routes: Route[] = [];

    if (find) {
        routes.push(defineRoute({
            method: "GET",
            path,
            summary: `Get a ${type.type}`,
            tags: ["versia"],
            signed: true,
            contentType: versiaJson,
            params: z.object({ id: v0_7.Id }),
            responses: { 200: type.schema },
            handler: async (ctx, { params, signedBy }) => {
                const entity = await find(ctx, params.id, signedBy);
                if (entity === undefined) {
                    throw await isDeleted(ctx, type.type, params.id) ? new Gone() : new NotFound();
                }
                if (await bySuspendedUser(ctx, entity, ctx.urls.domain)) throw new NotFound();

                return { status: 200, body: entity };
            },
        }));
    }

    // A route for each collection, since a name like `pub.versia:likes/Likes` has a `/`, so it
    // can't be one parameter.
    for (const [name, provider] of Object.entries(collections ?? {})) {
        routes.push(defineRoute({
            method: "GET",
            path: `${path}/collections/${name}`,
            summary: `Get the ${name} collection of a ${type.type}`,
            tags: ["versia"],
            signed: true,
            contentType: versiaJson,
            params: z.object({ id: v0_7.Id }),
            query: CollectionPage,
            responses: { 200: z.union([v0_7.Collection, v0_7.ReferenceCollection]) },
            handler: async (ctx, { params, query, signedBy }) => {
                const page = await provider(ctx, params.id, query, signedBy);
                if (page === undefined) {
                    throw await isDeleted(ctx, type.type, params.id) ? new Gone() : new NotFound();
                }
                if (await bySuspendedUser(ctx, page, ctx.urls.domain)) throw new NotFound();

                const { author: _author, ...body } = page;

                return { status: 200, body };
            },
        }));
    }

    return routes;
};

/** The routes where remote instances fetch local entities, for every type that can be fetched. */
export const entityRoutes = (registry: Registry): readonly Route[] =>
    [...registry.types.values()].flatMap(routesOf);

const Typed = z.object({ type: z.string() });

/** Extension types are namespaced, like `pub.versia:likes/Like`; core ones aren't. */
const isExtensionType = (type: string) => type.includes(":");

/** A schema's problems by field path, as the client API reports them. */
const detailsOf = (error: z.ZodError) => {
    const details: Record<string, string[]> = {};
    for (const issue of error.issues) {
        (details[["body", ...issue.path.map(String)].join(".")] ??= []).push(issue.message);
    }

    return details;
};

/** An entity and its type, once validated. */
export type Checked = { readonly type: EntityType; readonly entity: unknown };

/**
 * Validates an entity's body: it must be Versia JSON, of a type in `registry`, matching its schema.
 * It throws when it isn't, and returns `undefined` for an extension type Verso doesn't know, which
 * the spec says to drop.
 * @see https://versia.pub/extensions
 */
export const checkEntity = (registry: Registry, body: Uint8Array): Checked | undefined => {
    const parsed = v0_7.parseJson(body);
    if (!parsed.ok) throw new BadRequest(`The body isn't valid Versia JSON: ${parsed.reason}`);

    const typed = Typed.safeParse(parsed.value);
    if (!typed.success) throw new ValidationFailed(detailsOf(typed.error));

    const type = registry.types.get(typed.data.type);
    if (!type) {
        if (isExtensionType(typed.data.type)) return undefined;
        throw new ValidationFailed({ "body.type": [`Unknown type ${typed.data.type}`] });
    }

    const checked = type.schema.safeParse(parsed.value);
    if (!checked.success) throw new ValidationFailed(detailsOf(checked.error));

    return { type, entity: checked.data };
};
