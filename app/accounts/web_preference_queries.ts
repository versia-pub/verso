import type { Context } from "../kernel/context.ts";

/** The stored settings of an account, and their version. */
export type WebPreferencesRow = { readonly data: string; readonly version: number };

/** What to store for an account: its settings as JSON, at version 1 if they are new. */
export type WebPreferencesValues = {
    readonly account_id: string;
    readonly data: string;
    readonly version: 1;
    readonly updated_at: Date;
};

/** The web app settings of `accountId`, if it has saved any. */
export const selectWebPreferences = (
    ctx: Context,
    accountId: string,
): Promise<WebPreferencesRow | undefined> =>
    ctx.db.selectFrom("web_preferences").select(["data", "version"])
        .where("account_id", "=", accountId)
        .executeTakeFirst();

/** Stores `values`, or replaces the settings there are and bumps their version, and returns it. */
export const upsertWebPreferences = async (
    ctx: Context,
    values: WebPreferencesValues,
): Promise<number> => {
    const row = await ctx.db.insertInto("web_preferences").values(values)
        .onConflict((conflict) =>
            conflict.column("account_id").doUpdateSet((eb) => ({
                data: values.data,
                version: eb("web_preferences.version", "+", 1),
                updated_at: values.updated_at,
            }))
        )
        .returning("version")
        .executeTakeFirstOrThrow();

    return row.version;
};

/** Stores `values` unless the account has settings, and returns the version if it stored them. */
export const insertWebPreferences = async (
    ctx: Context,
    values: WebPreferencesValues,
): Promise<number | undefined> => {
    const row = await ctx.db.insertInto("web_preferences").values(values)
        .onConflict((conflict) => conflict.column("account_id").doNothing())
        .returning("version")
        .executeTakeFirst();

    return row?.version;
};

/**
 * Replaces the settings of `accountId` with `data` and bumps their version, if it is one of
 * `versions`. Returns the new version, or `undefined` if it isn't.
 */
export const updateWebPreferencesAtVersions = async (
    ctx: Context,
    accountId: string,
    data: string,
    updatedAt: Date,
    versions: readonly number[],
): Promise<number | undefined> => {
    const row = await ctx.db.updateTable("web_preferences")
        .set((eb) => ({ data, version: eb("version", "+", 1), updated_at: updatedAt }))
        .where("account_id", "=", accountId)
        .where("version", "in", versions)
        .returning("version")
        .executeTakeFirst();

    return row?.version;
};
