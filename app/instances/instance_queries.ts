import { countAll, readCount } from "../db/count.ts";
import type { Context } from "../kernel/context.ts";
import type { InstancesTable } from "./tables.ts";

/** The id of the instance at `domain`, if Verso has it. */
export const findInstanceId = async (ctx: Context, domain: string): Promise<string | undefined> =>
    (await ctx.db.selectFrom("instances").select("id").where("domain", "=", domain)
        .executeTakeFirst())?.id;

/** Whether the instance at `domain` accepts instance messages, as it last said. */
export const takesMessages = async (ctx: Context, domain: string): Promise<boolean> =>
    (await ctx.db.selectFrom("instances").select("takes_messages").where("domain", "=", domain)
        .executeTakeFirst())?.takes_messages === true;

/** The domains of every other instance this one has stored, sorted. */
export const instanceDomains = async (ctx: Context): Promise<string[]> =>
    (await ctx.db.selectFrom("instances").select("domain").orderBy("domain").execute())
        .map((row) => row.domain);

/** The ids of every other instance this one has stored. */
export const allInstanceIds = async (ctx: Context): Promise<string[]> =>
    (await ctx.db.selectFrom("instances").select("id").execute()).map((row) => row.id);

/** How many other instances this one has stored. */
export const countInstances = async (ctx: Context): Promise<number> =>
    readCount(await ctx.db.selectFrom("instances").select(countAll).executeTakeFirstOrThrow());

/**
 * How many instances are parked at `now`, so nothing is sent to them until their wait ends, and how
 * many couldn't be reached the last time Verso tried.
 */
export const reachabilityCounts = async (
    ctx: Context,
    now: Date,
): Promise<{ readonly parked: number; readonly unreachable: number }> => {
    const parked = await ctx.db.selectFrom("instances").select(countAll)
        .where("parked_until", ">", now)
        .executeTakeFirstOrThrow();
    const unreachable = await ctx.db.selectFrom("instances").select(countAll)
        .where("unreachable_since", "is not", null)
        .executeTakeFirstOrThrow();

    return { parked: readCount(parked), unreachable: readCount(unreachable) };
};

/** The domain of the instance `id`, if there is one. */
export const domainOf = async (ctx: Context, id: string): Promise<string | undefined> =>
    (await ctx.db.selectFrom("instances").select("domain").where("id", "=", id)
        .executeTakeFirst())?.domain;

/** The domains of the instances `ids` that are on `protocol`, sorted. */
export const domainsOf = async (
    ctx: Context,
    ids: readonly string[],
    protocol: InstancesTable["protocol"],
): Promise<string[]> => {
    if (ids.length === 0) return [];

    const rows = await ctx.db.selectFrom("instances").select("domain")
        .where("id", "in", ids)
        .where("protocol", "=", protocol)
        .orderBy("domain")
        .execute();

    return rows.map((row) => row.domain);
};

/**
 * The domains of the instances `ids` that are on `protocol`, sorted, except those that have been
 * unreachable since `before` or earlier.
 */
export const reachableDomainsOf = async (
    ctx: Context,
    ids: readonly string[],
    protocol: InstancesTable["protocol"],
    before: Date,
): Promise<string[]> => {
    if (ids.length === 0) return [];

    const rows = await ctx.db.selectFrom("instances").select("domain")
        .where("id", "in", ids)
        .where("protocol", "=", protocol)
        .where((eb) =>
            eb.or([eb("unreachable_since", "is", null), eb("unreachable_since", ">", before)])
        )
        .orderBy("domain")
        .execute();

    return rows.map((row) => row.domain);
};

/** What an instance's metadata said when it was last fetched. */
export type InstanceMetadataColumns = {
    readonly public_key: string;
    readonly key_fetched_at: Date;
    readonly takes_messages: boolean;
    readonly metadata_failed_at: null;
};

/** Stores an instance's fetched metadata in its row, which it creates if there is none yet. */
export const saveInstanceMetadata = async (
    ctx: Context,
    domain: string,
    metadata: InstanceMetadataColumns,
): Promise<void> => {
    await ctx.db.insertInto("instances")
        .values({
            id: ctx.ids(),
            domain,
            protocol: "versia",
            ...metadata,
            created_at: ctx.clock.now(),
        })
        .onConflict((conflict) => conflict.column("domain").doUpdateSet(metadata))
        .execute();
};

/** Records that fetching an instance's metadata failed at `at`. */
export const markMetadataFailed = async (
    ctx: Context,
    domain: string,
    at: Date,
): Promise<void> => {
    await ctx.db.updateTable("instances")
        .set({ metadata_failed_at: at })
        .where("domain", "=", domain)
        .execute();
};

/** The key Verso has for the instance at `domain`, and when it was fetched, if it has one. */
export const findStoredKey = (
    ctx: Context,
    domain: string,
): Promise<Pick<InstancesTable, "public_key" | "key_fetched_at"> | undefined> =>
    ctx.db.selectFrom("instances")
        .select(["public_key", "key_fetched_at"])
        .where("domain", "=", domain)
        .executeTakeFirst();

/**
 * The domains of the Versia instances whose key was fetched before `before`, or never, sorted.
 * Instances marked unreachable, or whose metadata failed to fetch since `before`, aren't included.
 */
export const staleKeyDomains = async (ctx: Context, before: Date): Promise<string[]> => {
    const rows = await ctx.db.selectFrom("instances").select("domain")
        .where("protocol", "=", "versia")
        .where("public_key", "is not", null)
        .where("unreachable_since", "is", null)
        .where((eb) => eb.or([eb("key_fetched_at", "is", null), eb("key_fetched_at", "<", before)]))
        .where((eb) =>
            eb.or([eb("metadata_failed_at", "is", null), eb("metadata_failed_at", "<", before)])
        )
        .orderBy("domain")
        .execute();

    return rows.map((row) => row.domain);
};
