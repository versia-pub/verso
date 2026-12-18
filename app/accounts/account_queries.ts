/**
 * Accounts, local and remote: finding, adding and changing them.
 * @module
 */
import {
    type Expression,
    type ExpressionBuilder,
    type Insertable,
    type Selectable,
    sql,
    type SqlBool,
    type Updateable,
} from "kysely";
import { batchesOf } from "../db/batches.ts";
import { countAll, readCount } from "../db/count.ts";
import type { Database } from "../db/database.ts";
import { type PageBounds, readPage } from "../db/paging.ts";
import type { Context } from "../kernel/context.ts";
import type { MediaRow } from "../media/media_queries.ts";
import type { AccountDecorationsTable, AccountsTable, DecorationKind } from "./tables.ts";

/**
 * An account, with the domain of its instance (`null` for the local instance), and its own
 * pictures, if it has them: the URLs of a remote account's, the keys of a local account's and their
 * previews once processed, and their descriptions.
 */
export type AccountRow = Selectable<AccountsTable> & {
    readonly domain: string | null;
    readonly avatar_url: string | null;
    readonly avatar_sha256: string | null;
    readonly avatar_preview_sha256: string | null;
    readonly avatar_description: string | null;
    readonly header_url: string | null;
    readonly header_sha256: string | null;
    readonly header_preview_sha256: string | null;
    readonly header_description: string | null;
};

/**
 * Whether an account named `username`, ignoring case, is on the instance `instanceId` (or local if
 * it is `null`), written the way the unique index on them is, so lookups use it.
 */
const named =
    (instanceId: string | null, username: string) =>
    (eb: ExpressionBuilder<Database, "accounts">) =>
        eb.and([
            eb(eb.fn("coalesce", ["accounts.instance_id", eb.val("")]), "=", instanceId ?? ""),
            eb(eb.fn("lower", ["accounts.username"]), "=", username.toLowerCase()),
        ]);

/**
 * Accounts with their instance's domain and their pictures' URLs, which everything that displays an
 * account needs. It joins the instances and media tables rather than going through those modules,
 * so that a page of accounts takes one query.
 */
const accountRows = (ctx: Pick<Context, "db">) =>
    ctx.db.selectFrom("accounts")
        .leftJoin("instances", "instances.id", "accounts.instance_id")
        .leftJoin("media as avatar", "avatar.id", "accounts.avatar_id")
        .leftJoin("media as header", "header.id", "accounts.header_id")
        .selectAll("accounts")
        .select((eb) => [
            "instances.domain",
            "avatar.url as avatar_url",
            // A picture's key, once processed or cached; until then it is the upload's, or none.
            eb.case().when("avatar.processed_at", "is not", null).then(eb.ref("avatar.sha256"))
                .else(null).end().as("avatar_sha256"),
            "avatar.preview_sha256 as avatar_preview_sha256",
            "avatar.description as avatar_description",
            "header.url as header_url",
            eb.case().when("header.processed_at", "is not", null).then(eb.ref("header.sha256"))
                .else(null).end().as("header_sha256"),
            "header.preview_sha256 as header_preview_sha256",
            "header.description as header_description",
        ]);

/** The account `id`, with its instance's domain, or `undefined` if there is none. */
export const findAccount = (ctx: Context, id: string): Promise<AccountRow | undefined> =>
    accountRows(ctx).where("accounts.id", "=", id).executeTakeFirst();

/** An account's id, with its picture ids. */
export type AccountPictures = Pick<AccountRow, "id" | "avatar_id" | "header_id">;

/** The accounts in `ids` that exist, in no particular order, however many `ids` there are. */
export const findAccounts = async (
    ctx: Pick<Context, "db">,
    ids: readonly string[],
): Promise<AccountRow[]> => {
    const rows = [];
    for (const batch of batchesOf(ids)) {
        rows.push(...await accountRows(ctx).where("accounts.id", "in", batch).execute());
    }

    return rows;
};

/** The local account named `username`, ignoring case, or `undefined` if there is none. */
export const findLocalAccount = (
    ctx: Context,
    username: string,
): Promise<AccountRow | undefined> =>
    accountRows(ctx).where(named(null, username)).executeTakeFirst();

/**
 * The account named `username`, ignoring case, on the instance `instanceId`, or `undefined` if
 * Verso doesn't have it.
 */
export const findRemoteAccountByName = (
    ctx: Context,
    username: string,
    instanceId: string,
): Promise<AccountRow | undefined> =>
    accountRows(ctx).where(named(instanceId, username)).executeTakeFirst();

/**
 * Which of `ids` are accounts, in no particular order, other than suspended ones unless
 * `withSuspended`.
 */
export const existingAccountIds = async (
    ctx: Context,
    ids: readonly string[],
    withSuspended = true,
): Promise<string[]> => {
    if (ids.length === 0) return [];

    let query = ctx.db.selectFrom("accounts").select("id").where("id", "in", ids);
    if (!withSuspended) query = query.where("suspended_at", "is", null);
    const rows = await query.execute();

    return rows.map((row) => row.id);
};

/** The username of an account, which must exist. */
export const getUsername = async (ctx: Context, accountId: string): Promise<string> => {
    const { username } = await ctx.db.selectFrom("accounts")
        .select("username")
        .where("id", "=", accountId)
        .executeTakeFirstOrThrow();

    return username;
};

/** The instances in `instances` that host any of the accounts `ids`, in no particular order. */
export const instancesHosting = async (ctx: Context, ids: readonly string[]): Promise<string[]> => {
    if (ids.length === 0) return [];

    const rows = await ctx.db.selectFrom("accounts").select("instance_id").distinct()
        .where("id", "in", ids)
        .execute();

    // Local accounts have no instance.
    return rows.flatMap((row) => row.instance_id ?? []);
};

/** How many statuses this instance's accounts have posted, as each account counts them. */
export const countLocalStatuses = async (ctx: Context): Promise<number> =>
    readCount(
        await ctx.db.selectFrom("accounts")
            .select((eb) =>
                eb.fn.sum<number | string | bigint | null>("statuses_count").as("count")
            )
            .where("instance_id", "is", null)
            .executeTakeFirstOrThrow(),
    );

/** How many local accounts were created from `since` and before `until`. */
export const countLocalAccountsCreated = async (
    ctx: Context,
    since: Date,
    until: Date,
): Promise<number> =>
    readCount(
        await ctx.db.selectFrom("accounts")
            .select(countAll)
            .where("instance_id", "is", null)
            .where("created_at", ">=", since)
            .where("created_at", "<", until)
            .executeTakeFirstOrThrow(),
    );

/** How many accounts this instance has. */
export const countLocalAccounts = async (ctx: Context): Promise<number> =>
    readCount(
        await ctx.db.selectFrom("accounts")
            .select(countAll)
            .where("instance_id", "is", null)
            .executeTakeFirstOrThrow(),
    );

/**
 * The usernames of local accounts that start with `start`, ignoring case, in lowercase. In `like`,
 * `_` matches any character, so a few extra usernames may be found.
 */
export const localUsernamesStartingWith = async (
    ctx: Context,
    start: string,
): Promise<Set<string>> => {
    const rows = await ctx.db.selectFrom("accounts")
        .select("username")
        .where("instance_id", "is", null)
        .where(sql<string>`lower(username)`, "like", `${start.toLowerCase()}%`)
        .execute();

    return new Set(rows.map((row) => row.username.toLowerCase()));
};

/** Creates a local account. Returns whether it did, which it doesn't if the username is taken. */
export const insertLocalAccount = async (
    ctx: Context,
    account: { readonly id: string; readonly username: string; readonly displayName: string },
): Promise<boolean> => {
    const inserted = await ctx.db.insertInto("accounts")
        .values({
            id: account.id,
            username: account.username,
            instance_id: null,
            remote_id: null,
            created_at: ctx.clock.now(),
            display_name: account.displayName,
        })
        .onConflict((conflict) => conflict.doNothing())
        .returning("id")
        .executeTakeFirst();

    return inserted !== undefined;
};

/** What a remote account says about itself, as columns. */
export type RemoteProfile = Required<
    Pick<
        Insertable<AccountsTable>,
        | "username"
        | "display_name"
        | "note"
        | "note_format"
        | "note_html"
        | "fields"
        | "pronouns"
        | "birthday"
        | "location"
        | "timezone"
        | "url"
        | "html_version"
        | "locked"
        | "indexable"
    >
>;

/**
 * Frees `username` on the instance `instanceId` by renaming the account that has it to `~` followed
 * by its remote id (which no username can be), and marking it to be fetched again, which gives it
 * its new name. Usernames are unique per instance, so an account saved with that username has taken
 * it from whichever account Verso last saw before it changed, or else is that account.
 */
export const releaseRemoteUsername = async (
    ctx: Context,
    instanceId: string,
    username: string,
): Promise<void> => {
    await ctx.db.updateTable("accounts")
        .set((eb) => ({
            username: eb(eb.val("~"), "||", eb.ref("remote_id")),
            fetched_at: new Date(0),
        }))
        .where(named(instanceId, username))
        .execute();
};

/**
 * Adds a remote account or, if it is known by its id on its instance, replaces what it says about
 * itself. Either way, it is marked as fetched now. Returns its local id and its pictures.
 */
export const upsertRemoteAccount = async (
    ctx: Context,
    account: {
        readonly instanceId: string;
        readonly remoteId: string;
        readonly createdAt: Date;
        /** When its profile last changed, if its instance says. */
        readonly updatedAt: Date | null;
        readonly profile: RemoteProfile;
    },
): Promise<AccountPictures> => {
    const changes = {
        ...account.profile,
        updated_at: account.updatedAt,
        fetched_at: ctx.clock.now(),
    };

    return await ctx.db.insertInto("accounts")
        .values({
            id: ctx.ids(),
            instance_id: account.instanceId,
            remote_id: account.remoteId,
            created_at: account.createdAt,
            ...changes,
        })
        .onConflict((conflict) =>
            conflict.columns(["instance_id", "remote_id"]).doUpdateSet(changes)
        )
        .returning(["id", "avatar_id", "header_id"])
        .executeTakeFirstOrThrow();
};

/** A remote account's pictures and the version of its profile that Verso holds. */
export type HeldRemoteAccount = AccountPictures & Pick<AccountRow, "created_at" | "updated_at">;

/** A remote account, by its id on its instance, with its pictures and version. */
export const findRemoteAccount = (
    ctx: Context,
    instanceId: string,
    remoteId: string,
): Promise<HeldRemoteAccount | undefined> =>
    ctx.db.selectFrom("accounts")
        .select(["id", "avatar_id", "header_id", "created_at", "updated_at"])
        .where("instance_id", "=", instanceId)
        .where("remote_id", "=", remoteId)
        .executeTakeFirst();

/** A remote account, by its instance's domain and its id there, with when it was fetched. */
export const findRemoteAccountAt = (
    ctx: Context,
    domain: string,
    remoteId: string,
): Promise<{ id: string; fetched_at: Date | null } | undefined> =>
    ctx.db.selectFrom("accounts")
        .innerJoin("instances", "instances.id", "accounts.instance_id")
        .select(["accounts.id", "accounts.fetched_at"])
        .where("instances.domain", "=", domain)
        .where("accounts.remote_id", "=", remoteId)
        .executeTakeFirst();

/** Points an account at its pictures in `media`. */
export const setAccountPictures = async (
    ctx: Context,
    id: string,
    pictures: { readonly avatar_id: string | null; readonly header_id: string | null },
): Promise<void> => {
    await ctx.db.updateTable("accounts").set(pictures).where("id", "=", id).execute();
};

/** A decoration of an account, without the account: where it goes, and its media in `media`. */
export type AccountDecoration = Omit<Selectable<AccountDecorationsTable>, "account_id">;

/** The decorations of the account `accountId`, in the order of their slots. */
export const findAccountDecorations = (
    ctx: Context,
    accountId: string,
): Promise<AccountDecoration[]> =>
    ctx.db.selectFrom("account_decorations")
        .select(["kind", "position", "media_id"])
        .where("account_id", "=", accountId)
        .orderBy("kind")
        .orderBy("position")
        .execute();

/** Replaces the decorations of the account `accountId` with `decorations`. */
export const replaceAccountDecorations = async (
    ctx: Context,
    accountId: string,
    decorations: readonly AccountDecoration[],
): Promise<void> => {
    await ctx.db.deleteFrom("account_decorations").where("account_id", "=", accountId).execute();
    if (decorations.length === 0) return;

    await ctx.db.insertInto("account_decorations")
        .values(decorations.map((decoration) => ({ account_id: accountId, ...decoration })))
        .execute();
};

/** Replaces the decorations of the kind `kind` of the account `accountId` with `mediaIds`. */
export const replaceDecorationKind = async (
    ctx: Context,
    accountId: string,
    kind: DecorationKind,
    mediaIds: readonly string[],
): Promise<void> => {
    await ctx.db.deleteFrom("account_decorations")
        .where("account_id", "=", accountId)
        .where("kind", "=", kind)
        .execute();
    if (mediaIds.length === 0) return;

    await ctx.db.insertInto("account_decorations")
        .values(mediaIds.map((media_id, position) => ({
            account_id: accountId,
            kind,
            position,
            media_id,
        })))
        .execute();
};

/** A decoration of an account, with its media. */
export type ShownDecoration = {
    readonly kind: DecorationKind;
    readonly position: number;
    readonly media: MediaRow;
};

/**
 * The decorations of the accounts `ids`, with their media, by account, each in the order of their
 * slots. Accounts without any are left out.
 */
export const decorationsOfAccounts = async (
    ctx: Context,
    ids: readonly string[],
): Promise<Map<string, ShownDecoration[]>> => {
    const decorations = new Map<string, ShownDecoration[]>();

    for (const batch of batchesOf(ids)) {
        const rows = await ctx.db.selectFrom("account_decorations")
            .innerJoin("media", "media.id", "account_decorations.media_id")
            .selectAll("media")
            .select([
                "account_decorations.account_id as decorated_id",
                "account_decorations.kind as decoration_kind",
                "account_decorations.position as decoration_position",
            ])
            .where("account_decorations.account_id", "in", batch)
            .orderBy("account_decorations.kind")
            .orderBy("account_decorations.position")
            .execute();

        for (const { decorated_id, decoration_kind, decoration_position, ...media } of rows) {
            const shown = decorations.get(decorated_id) ?? [];
            shown.push({ kind: decoration_kind, position: decoration_position, media });
            decorations.set(decorated_id, shown);
        }
    }

    return decorations;
};

/** The ids of the media that decorate the accounts `ids`. */
export const findDecorationMedia = async (
    ctx: Context,
    ids: readonly string[],
): Promise<string[]> => {
    const media = [];
    for (const batch of batchesOf(ids)) {
        const rows = await ctx.db.selectFrom("account_decorations").select("media_id")
            .where("account_id", "in", batch)
            .execute();
        media.push(...rows.map((row) => row.media_id));
    }

    return media;
};

/**
 * The id of the account that has the media `mediaId` as its avatar, header or a decoration, if
 * any.
 */
export const findAccountByPicture = async (
    ctx: Context,
    mediaId: string,
): Promise<string | undefined> =>
    (await ctx.db.selectFrom("accounts").select("id")
        .where((eb) =>
            eb.or([
                eb("avatar_id", "=", mediaId),
                eb("header_id", "=", mediaId),
                eb(
                    "id",
                    "in",
                    eb.selectFrom("account_decorations").select("account_id")
                        .where("media_id", "=", mediaId),
                ),
            ])
        )
        .executeTakeFirst())?.id;

/** Deletes an account. */
export const deleteAccount = async (ctx: Context, id: string): Promise<void> => {
    await ctx.db.deleteFrom("accounts").where("id", "=", id).execute();
};

/** Deletes the accounts `ids`, at least one, with everything that refers to them. */
export const deleteAccounts = async (ctx: Context, ids: readonly string[]): Promise<void> => {
    await ctx.db.deleteFrom("accounts").where("id", "in", ids).execute();
};

/**
 * Suspends the account `id` from `at`, or unsuspends it if `at` is `null`. Returns whether that
 * changed it: an account already suspended stays suspended from when it first was, and a deleted
 * one stays suspended.
 */
export const setSuspendedAt = async (
    ctx: Context,
    id: string,
    at: Date | null,
): Promise<boolean> => {
    let query = ctx.db.updateTable("accounts")
        .set({ suspended_at: at })
        .where("id", "=", id)
        .where("suspended_at", at === null ? "is not" : "is", null);
    if (at === null) query = query.where("deleted_at", "is", null);

    const { numUpdatedRows } = await query.executeTakeFirst();

    return numUpdatedRows > 0n;
};

/**
 * Empties the local account `id` of its profile and counts, and marks it deleted from `at`, unless
 * it already was. Its pictures and decorations go when its media is deleted. Returns whether it
 * wasn't deleted before.
 */
export const emptyAccount = async (ctx: Context, id: string, at: Date): Promise<boolean> => {
    const before = await ctx.db.selectFrom("accounts").select("deleted_at")
        .where("id", "=", id)
        .where("instance_id", "is", null)
        .executeTakeFirst();
    if (before === undefined) return false;

    await ctx.db.updateTable("accounts")
        .set({
            display_name: "",
            note: "",
            note_format: "text/plain",
            note_html: "",
            fields: [],
            pronouns: {},
            birthday: null,
            location: null,
            timezone: null,
            locked: false,
            bot: false,
            discoverable: false,
            trendable: false,
            indexable: false,
            attribution_domains: [],
            statuses_count: 0,
            followers_count: 0,
            following_count: 0,
            last_status_at: null,
            deleted_at: before.deleted_at ?? at,
        })
        .where("id", "=", id)
        .execute();

    return before.deleted_at === null;
};

/**
 * Silences the account `id` from `at`, or lifts its silence if `at` is `null`. Returns whether that
 * changed it: an account already silenced stays silenced from when it first was.
 */
export const setSilencedAt = async (
    ctx: Context,
    id: string,
    at: Date | null,
): Promise<boolean> => {
    const { numUpdatedRows } = await ctx.db.updateTable("accounts")
        .set({ silenced_at: at })
        .where("id", "=", id)
        .where("silenced_at", at === null ? "is not" : "is", null)
        .executeTakeFirst();

    return numUpdatedRows > 0n;
};

/**
 * Whether the user `id` on the instance `domain`, or the local user `id` if `domain` is `null`, is
 * one Verso has and has suspended.
 */
export const isSuspended = async (
    ctx: Context,
    domain: string | null,
    id: string,
): Promise<boolean> => {
    const query = domain === null
        ? ctx.db.selectFrom("accounts").select("accounts.id")
            .where("accounts.instance_id", "is", null)
            .where("accounts.id", "=", id)
        : ctx.db.selectFrom("accounts").select("accounts.id")
            .innerJoin("instances", "instances.id", "accounts.instance_id")
            .where("instances.domain", "=", domain)
            .where("accounts.remote_id", "=", id);

    return await query.where("accounts.suspended_at", "is not", null).executeTakeFirst() !==
        undefined;
};

/** Whether the account `id` has `column` null (`"is"`) or set (`"is not"`). */
const accountHas = async (
    ctx: Context,
    id: string,
    column: "instance_id" | "suspended_at" | "silenced_at" | "deleted_at",
    nullness: "is" | "is not",
): Promise<boolean> =>
    await ctx.db.selectFrom("accounts").select("id")
        .where("id", "=", id)
        .where(column, nullness, null)
        .executeTakeFirst() !== undefined;

/** Whether Verso has the local user `id`, which it doesn't once they are removed. */
export const hasLocalUser = (ctx: Context, id: string): Promise<boolean> =>
    accountHas(ctx, id, "instance_id", "is");

/** Whether the account `accountId`, local or remote, is suspended. */
export const isAccountSuspended = (ctx: Context, accountId: string): Promise<boolean> =>
    accountHas(ctx, accountId, "suspended_at", "is not");

/** Whether the account `accountId`, local or remote, is silenced. */
export const isAccountSilenced = (ctx: Context, accountId: string): Promise<boolean> =>
    accountHas(ctx, accountId, "silenced_at", "is not");

/** Whether the local account `accountId` was deleted and kept empty. */
export const isAccountDeleted = (ctx: Context, accountId: string): Promise<boolean> =>
    accountHas(ctx, accountId, "deleted_at", "is not");

/** Columns of an account to update. */
export type AccountChanges = Updateable<AccountsTable>;

/** Updates a local account. Columns that are omitted or set to `undefined` stay as they are. */
export const updateLocalAccount = async (
    ctx: Context,
    id: string,
    changes: AccountChanges,
): Promise<void> => {
    // Kysely omits the columns set to `undefined`, and an update must set something.
    if (Object.values(changes).every((value) => value === undefined)) return;

    await ctx.db.updateTable("accounts")
        .set(changes)
        .where("id", "=", id)
        .where("instance_id", "is", null)
        .execute();
};

/**
 * Which accounts a moderator lists. `status` is `active` for those not suspended, or `silenced` or
 * `suspended`. Mastodon's `pending`, `disabled` and `sensitized` match nothing, as Verso doesn't
 * have them, and nor does `untracked`, which is set when a filter Verso can't apply was given, such
 * as an email address.
 */
export type AdminAccountFilter = {
    readonly origin?: "local" | "remote";
    readonly status?: "active" | "pending" | "disabled" | "silenced" | "suspended" | "sensitized";
    /** Usernames that start with this, ignoring case. */
    readonly username?: string;
    /** Display names that start with this, ignoring case. */
    readonly displayName?: string;
    /** Accounts on the instance with this domain. */
    readonly domain?: string;
    /** Accounts with any of these roles. */
    readonly roleIds?: readonly string[];
    readonly untracked?: boolean;
};

/** Whether `column` starts with `start`, ignoring case. Wildcards in `start` are themselves. */
const startsWithIgnoringCase = (column: string, start: string): Expression<SqlBool> => {
    const escaped = start.toLowerCase().replaceAll(/[\\%_]/g, (character) => `\\${character}`);
    return sql<SqlBool>`lower(${sql.ref(column)}) LIKE ${`${escaped}%`} ESCAPE '\\'`;
};

/** A page of the accounts that `filter` matches, the latest created first. */
export const adminAccountPage = async (
    ctx: Context,
    filter: AdminAccountFilter,
    page: PageBounds,
): Promise<AccountRow[]> => {
    const untracked = ["pending", "disabled", "sensitized"];
    if (filter.untracked || untracked.includes(filter.status ?? "")) return [];
    if (filter.roleIds?.length === 0) return [];

    let query = accountRows(ctx);
    if (filter.origin === "local") query = query.where("accounts.instance_id", "is", null);
    if (filter.origin === "remote") query = query.where("accounts.instance_id", "is not", null);
    if (filter.status === "active") query = query.where("accounts.suspended_at", "is", null);
    if (filter.status === "silenced") query = query.where("accounts.silenced_at", "is not", null);
    if (filter.status === "suspended") {
        query = query.where("accounts.suspended_at", "is not", null);
    }
    if (filter.username !== undefined) {
        query = query.where(startsWithIgnoringCase("accounts.username", filter.username));
    }
    if (filter.displayName !== undefined) {
        query = query.where(startsWithIgnoringCase("accounts.display_name", filter.displayName));
    }
    if (filter.domain !== undefined) query = query.where("instances.domain", "=", filter.domain);

    const roleIds = filter.roleIds;
    if (roleIds !== undefined) {
        query = query.where((eb) =>
            eb.exists(
                eb.selectFrom("account_roles")
                    .select("account_roles.account_id")
                    .whereRef("account_roles.account_id", "=", "accounts.id")
                    .where("account_roles.role_id", "in", roleIds),
            )
        );
    }

    return await readPage(query, "accounts.id", page);
};

/** Stores that the remote account `accountId` moved from `previous`, or from none if `null`. */
export const updatePreviousReference = async (
    ctx: Context,
    accountId: string,
    previous: { readonly host: string; readonly id: string } | null,
): Promise<void> => {
    await ctx.db.updateTable("accounts")
        .set({ previous_host: previous?.host ?? null, previous_id: previous?.id ?? null })
        .where("id", "=", accountId)
        .execute();
};

/** Marks the account `accountId` as moved to `movedToId` at `movedAt`. */
export const markAccountMoved = async (
    ctx: Context,
    accountId: string,
    movedToId: string,
    movedAt: Date,
): Promise<void> => {
    await ctx.db.updateTable("accounts")
        .set({ moved_to_account_id: movedToId, moved_at: movedAt })
        .where("id", "=", accountId)
        .execute();
};

/** Clears the move of the account with the id `remoteId` on the instance `host`. */
export const clearRemoteAccountMove = async (
    ctx: Context,
    host: string,
    remoteId: string,
): Promise<void> => {
    await ctx.db.updateTable("accounts")
        .set({ moved_to_account_id: null })
        .where("remote_id", "=", remoteId)
        .where(
            "instance_id",
            "=",
            (eb) => eb.selectFrom("instances").select("id").where("domain", "=", host),
        )
        .execute();
};

/** A remote account's HTML, as stored. */
export type StaleAccountHtml = Pick<AccountRow, "id" | "note_html" | "fields" | "html_version">;

/** Up to `limit` remote accounts after the id `after`, in id order, not at `version`. */
export const selectStaleAccountHtml = (
    ctx: Context,
    version: number,
    after: string,
    limit: number,
): Promise<StaleAccountHtml[]> =>
    ctx.db.selectFrom("accounts")
        .select(["id", "note_html", "fields", "html_version"])
        .where("instance_id", "is not", null)
        .where("html_version", "!=", version)
        .where("id", ">", after)
        .orderBy("id")
        .limit(limit)
        .execute();

/** Stores the account `id`'s sanitised HTML, if its `html_version` is still `from`. */
export const updateAccountHtml = async (
    ctx: Context,
    id: string,
    from: number,
    html: Pick<AccountRow, "note_html" | "fields" | "html_version">,
): Promise<void> => {
    await ctx.db.updateTable("accounts")
        .set(html)
        .where("id", "=", id)
        .where("html_version", "=", from)
        .execute();
};

/** Sets whether the statuses of the account `accountId` may trend. */
export const setAccountTrendable = async (
    ctx: Context,
    accountId: string,
    trendable: boolean,
): Promise<void> => {
    await ctx.db.updateTable("accounts").set({ trendable }).where("id", "=", accountId).execute();
};
