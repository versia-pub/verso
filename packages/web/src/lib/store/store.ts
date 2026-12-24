/**
 * A cache of one signed-in account's statuses, accounts, relationships and notification groups,
 * each held once, and the feeds that list them. It is thrown away when the account changes.
 * @module
 */
import type {
    Account,
    GroupedNotificationsResults,
    Notification,
    NotificationGroup,
    NotificationType,
    PageQuery,
    PartialAccountWithAvatar,
    Quote,
    Relationship,
    ShallowQuote,
    Status,
} from "../api/mod.ts";
import { type Cursors, Feed } from "./feed.ts";
import { groupCursors, groupKeyOf, joinGroup, wholeStatusesOf } from "./groups.ts";
import {
    accountKey,
    ACCOUNTS_KEY,
    feedKey,
    groupKey,
    relationshipKey,
    statusIdOf,
    statusKey,
} from "./keys.ts";
import { awaitParents, type LoadStatuses } from "./parents.ts";

/** A full quote with its status given by id. */
type StoredQuote = { readonly state: Quote["state"]; readonly quoted_status: string | null };

/** A status with its account, boosted status and quoted status given by id. */
type StoredStatus = Omit<Status, "account" | "reblog" | "quote"> & {
    readonly account: string;
    readonly reblog: string | null;
    readonly quote: StoredQuote | ShallowQuote | null;
};

/** How a feed of statuses loads. */
export type FeedOptions = {
    /** Whether its pages wait for the posts that replies answer, for rows that show them. */
    readonly parents?: boolean;
    /** Whether it keeps the posts of accounts the viewer mutes or blocks, as their profile does. */
    readonly keepsHidden?: boolean;
    /** Whether a status that comes again moves to the front, as one bookmarked again does. */
    readonly requeues?: boolean;
};

/** Whether two stored entities have the same data. */
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * The keys to listen to are `status:<id>`, `account:<id>`, `relationship:<id>`,
 * `group:<group_key>` and `feed:<name>`.
 * A status or group changes with the accounts and statuses it holds.
 */
export class Store {
    readonly #statuses = new Map<string, StoredStatus>();
    /** The ids of statuses that are gone: removed, or not sent when asked for. */
    readonly #missing = new Set<string>();
    readonly #accounts = new Map<string, Account>();
    /** The accounts that only a group's avatars are known of. */
    readonly #partialAccounts = new Map<string, PartialAccountWithAvatar>();
    /** The viewer's relationships, by the id of the other account. */
    readonly #relationships = new Map<string, Relationship>();
    readonly #groups = new Map<string, NotificationGroup>();
    /** The rebuilt objects, by key, until something they hold changes. */
    readonly #statusObjects = new Map<string, Status>();
    /** The keys of what holds the entity at a key, which change when it does. */
    readonly #dependents = new Map<string, Set<string>>();
    /** The keys of what the entity at a key holds, the other way round from `#dependents`. */
    readonly #holding = new Map<string, Set<string>>();
    /** The keys changed during the add in progress, and how many adds are nested in it. */
    readonly #pending = new Set<string>();
    #depth = 0;
    readonly #listeners = new Map<string, Set<() => void>>();
    readonly #feeds = new Map<string, Feed>();
    /** The names of the feeds made or asked for with `keepsHidden`, by any caller. */
    readonly #keepingHidden = new Set<string>();
    readonly #loadStatuses: LoadStatuses;

    /** `loadStatuses` fetches the parents of a feed's page. Without it none are fetched. */
    constructor(loadStatuses: LoadStatuses = () => Promise.resolve()) {
        this.#loadStatuses = loadStatuses;
    }

    /** Stores `account`, and tells its listeners if it differs from the stored one. */
    addAccount(account: Account): string {
        return this.#batch(() => this.#addAccount(account));
    }

    #addAccount(account: Account): string {
        const stored = this.#accounts.get(account.id);

        if (stored === undefined || !same(stored, account)) {
            this.#accounts.set(account.id, account);
            this.#pending.add(accountKey(account.id));
            if (stored?.acct !== account.acct) this.#pending.add(ACCOUNTS_KEY);
        }

        return account.id;
    }

    /** Stores `relationship`, and tells its listeners if it differs from the stored one. */
    addRelationship(relationship: Relationship): void {
        this.#batch(() => this.#addRelationship(relationship));
    }

    /** Stores each of `relationships`, telling the listeners of those that differ. */
    addRelationships(relationships: readonly Relationship[]): void {
        this.#batch(() => {
            for (const relationship of relationships) this.#addRelationship(relationship);
        });
    }

    #addRelationship(relationship: Relationship): void {
        const stored = this.#relationships.get(relationship.id);
        if (stored !== undefined && same(stored, relationship)) return;

        this.#relationships.set(relationship.id, relationship);
        this.#pending.add(relationshipKey(relationship.id));
    }

    /** Stores `status` with its account, boosted status and quoted status, and gives its id. */
    addStatus(status: Status): string {
        return this.#batch(() => this.#addStatus(status));
    }

    #addStatus(status: Status): string {
        const { account, reblog, quote, ...rest } = status;
        const key = statusKey(status.id);
        this.#addAccount(account);
        this.#holds(accountKey(account.id), key);

        const reblogId = reblog === null ? null : this.#addStatus(reblog);
        if (reblogId !== null) this.#holds(statusKey(reblogId), key);

        let storedQuote: StoredStatus["quote"];
        if (quote !== null && "quoted_status" in quote) {
            const quoted = quote.quoted_status === null
                ? null
                : this.#addStatus(quote.quoted_status);
            if (quoted !== null) this.#holds(statusKey(quoted), key);
            storedQuote = { state: quote.state, quoted_status: quoted };
        } else {
            storedQuote = quote;
        }

        const stored: StoredStatus = {
            ...rest,
            account: account.id,
            reblog: reblogId,
            quote: storedQuote,
        };
        const before = this.#statuses.get(status.id);

        this.#missing.delete(status.id);

        if (before === undefined || !same(before, stored)) {
            this.#statuses.set(status.id, stored);
            this.#pending.add(key);
        }

        return status.id;
    }

    /** Stores each of `statuses`, and gives their ids in the same order. */
    addStatuses(statuses: readonly Status[]): string[] {
        return this.#batch(() => statuses.map((status) => this.#addStatus(status)));
    }

    /**
     * Stores the groups of `results` with their accounts and statuses, and gives their keys in the
     * same order. An account that is only known in part is kept apart, so that `account` gives
     * only the full ones.
     */
    addGroups(results: GroupedNotificationsResults): string[] {
        return this.#batch(() => {
            for (const account of results.accounts) this.#addAccount(account);
            for (const partial of results.partial_accounts ?? []) this.#addPartialAccount(partial);
            for (const status of results.statuses) this.#addStatus(status);

            return results.notification_groups.map((group) => this.#addGroup(group));
        });
    }

    /**
     * Stores `notification` with its account and status, and adds it to its group. It gives the
     * group's key and whether the notification made the group, or `undefined` if the group has
     * the notification already. Only the types `grouped` share a group.
     */
    addLiveNotification(
        notification: Notification,
        grouped: readonly NotificationType[],
    ): { readonly key: string; readonly created: boolean } | undefined {
        return this.#batch(() => {
            const { account, status } = notification;
            this.#addAccount(account);
            if (status !== undefined) this.#addStatus(status);

            const key = groupKeyOf(notification, grouped);
            const before = this.#groups.get(key);
            const group = joinGroup(before, notification, key);
            if (group === undefined) return undefined;

            return { key: this.#addGroup(group), created: before === undefined };
        });
    }

    #addPartialAccount(account: PartialAccountWithAvatar): void {
        if (this.#accounts.has(account.id)) return;

        const stored = this.#partialAccounts.get(account.id);

        if (stored === undefined || !same(stored, account)) {
            this.#partialAccounts.set(account.id, account);
            this.#pending.add(accountKey(account.id));
        }
    }

    #addGroup(group: NotificationGroup): string {
        const key = groupKey(group.group_key);
        const before = this.#groups.get(group.group_key);

        // An older page, or one in flight while a live notification joined the group, only
        // extends how far back the group's page goes.
        if (
            before !== undefined &&
            before.most_recent_notification_id > group.most_recent_notification_id
        ) {
            const pageMinId = [before.page_min_id, group.page_min_id]
                .filter((id) => id !== undefined)
                .sort()[0];
            if (pageMinId !== before.page_min_id) {
                this.#groups.set(group.group_key, { ...before, page_min_id: pageMinId });
            }

            return group.group_key;
        }

        this.#release(key);
        for (const id of group.sample_account_ids) this.#holds(accountKey(id), key);
        if (group.status_id !== undefined) this.#holds(statusKey(group.status_id), key);

        if (before === undefined || !same(before, group)) {
            this.#groups.set(group.group_key, group);
            this.#pending.add(key);
        }

        return group.group_key;
    }

    /** The account as the server sent it. */
    account(id: string): Account | undefined {
        return this.#accounts.get(id);
    }

    /**
     * The account with the address `acct`, ignoring case, as the server sent it. It scans the
     * accounts, which the store never evicts, so a caller should run it per navigation, not per render.
     */
    accountByAcct(acct: string): Account | undefined {
        const wanted = acct.toLowerCase();

        for (const account of this.#accounts.values()) {
            if (account.acct.toLowerCase() === wanted) return account;
        }

        return undefined;
    }

    /** The relationship with the account `id`, as the server sent it. */
    relationship(id: string): Relationship | undefined {
        return this.#relationships.get(id);
    }

    /** The account as far as it is known: in full if it is stored so, else just its avatar. */
    avatarAccount(id: string): PartialAccountWithAvatar | undefined {
        return this.#accounts.get(id) ?? this.#partialAccounts.get(id);
    }

    /** The status with its account, boosted status and quoted status in it, as the server sent it. */
    status(id: string): Status | undefined {
        const key = statusKey(id);
        const built = this.#statusObjects.get(key);
        if (built !== undefined) return built;

        const stored = this.#statuses.get(id);
        if (stored === undefined) return undefined;

        const { account, reblog, quote, ...rest } = stored;
        const object: Status = {
            ...rest,
            account: this.#accountOf(account),
            reblog: reblog === null ? null : (this.status(reblog) ?? null),
            quote: this.#quoteOf(quote),
        };
        this.#statusObjects.set(key, object);

        return object;
    }

    /** The notification group as the server sent it. Read its accounts and status by id. */
    group(key: string): NotificationGroup | undefined {
        return this.#groups.get(key);
    }

    /** Whether the status is known to be gone. */
    missing(id: string): boolean {
        return this.#missing.has(id);
    }

    /** Records that the statuses are gone, and tells their listeners. */
    markMissing(ids: readonly string[]): void {
        this.#batch(() => {
            for (const id of ids) {
                if (this.#statuses.has(id)) continue;

                this.#missing.add(id);
                this.#pending.add(statusKey(id));
            }
        });
    }

    /** Drops the status and the statuses that boost it, from the store and from the feeds. */
    removeStatus(id: string): void {
        const key = statusKey(id);
        const boosts = [...(this.#dependents.get(key) ?? [])]
            .map(statusIdOf)
            .filter((boost) => boost !== undefined)
            .filter((boost) => this.#statuses.get(boost)?.reblog === id);
        const ids = [id, ...boosts];

        for (const removed of ids) {
            this.#statuses.delete(removed);
            this.#missing.add(removed);
        }
        for (const feed of this.#feeds.values()) {
            if (feed.kind === "status") feed.remove(ids);
        }

        const keys = ids.map(statusKey);
        this.#changed(keys);

        for (const removed of keys) {
            this.#release(removed);
            this.#dependents.delete(removed);
        }
    }

    /**
     * Takes the posts of the account `accountId`, its boosts and the boosts of its posts out of the
     * status feeds that don't keep them. The statuses stay stored.
     */
    hideAuthor(accountId: string): void {
        const by = (id: string): boolean => this.#statuses.get(id)?.account === accountId;
        const hidden = (id: string): boolean => {
            const reblog = this.#statuses.get(id)?.reblog;

            return by(id) || (typeof reblog === "string" && by(reblog));
        };

        for (const [name, feed] of this.#feeds) {
            if (feed.kind !== "status" || this.#keepingHidden.has(name)) continue;

            feed.remove([...feed.ids, ...feed.incoming].filter(hidden));
        }
    }

    /** Calls `fn` when what is at `key` changes, until the function returned is called. */
    listen(key: string, fn: () => void): () => void {
        const listeners = this.#listeners.get(key) ?? new Set();
        listeners.add(fn);
        this.#listeners.set(key, listeners);

        return () => {
            listeners.delete(fn);
            if (listeners.size === 0 && this.#listeners.get(key) === listeners) {
                this.#listeners.delete(key);
            }
        };
    }

    /** The feed of statuses called `name`, made with `load` if there is none. */
    feed(
        name: string,
        load: (query: PageQuery) => Promise<readonly Status[]>,
        { parents = true, keepsHidden = false, requeues = false }: FeedOptions = {},
    ): Feed {
        const loadIds = async (query: PageQuery): Promise<string[]> => {
            const statuses = await load(query);
            const ids = this.addStatuses(statuses);
            if (parents) await awaitParents(statuses, this.#loadStatuses);

            // A status deleted during the wait mustn't be listed.
            return ids.filter((id) => !this.#missing.has(id));
        };
        const feed = this.#feed(name, "status", loadIds, undefined, requeues);
        if (keepsHidden) this.#keepingHidden.add(name);

        return feed;
    }

    /**
     * Stores saved `statuses` and the `parents` they reply to, and shows `statuses` in the feed
     * `name`, if it can still be seeded.
     */
    seedFeed(name: string, statuses: readonly Status[], parents: readonly Status[] = []): void {
        const feed = this.#feeds.get(name);
        // Saved copies are older than any the store got since, which they mustn't overwrite.
        if (feed?.kind !== "status" || !feed.seedable) return;

        // Before the feed shows, so that its replies find them.
        this.addStatuses(parents);
        feed.seed(this.addStatuses(statuses));
    }

    /** The feed called `name`, if it was made. */
    existingFeed(name: string): Feed | undefined {
        return this.#feeds.get(name);
    }

    /** The feed of notification groups called `name`, made with `load` if there is none. */
    groupFeed(
        name: string,
        load: (query: PageQuery) => Promise<GroupedNotificationsResults>,
    ): Feed {
        return this.#feed(
            name,
            "group",
            async (query) => {
                const results = await load(query);
                const keys = this.addGroups(results);
                await awaitParents(wholeStatusesOf(results), this.#loadStatuses);

                return keys;
            },
            groupCursors((key) => this.#groups.get(key)),
        );
    }

    #feed(
        name: string,
        kind: Feed["kind"],
        load: (query: PageQuery) => Promise<string[]>,
        cursors?: Cursors,
        requeues?: boolean,
    ): Feed {
        let feed = this.#feeds.get(name);
        if (feed !== undefined && feed.kind !== kind) {
            throw new Error(`The feed ${name} holds ${feed.kind} ids, not ${kind} ids`);
        }

        if (feed === undefined) {
            feed = new Feed(kind, load, () => this.#emit(feedKey(name)), cursors, requeues);
            this.#feeds.set(name, feed);
        }

        return feed;
    }

    #accountOf(id: string): Account {
        const account = this.#accounts.get(id);
        if (account === undefined) throw new Error(`The store has no account ${id}`);

        return account;
    }

    #quoteOf(quote: StoredQuote | ShallowQuote | null): Quote | ShallowQuote | null {
        if (quote === null || !("quoted_status" in quote)) return quote;

        const quoted = quote.quoted_status === null ? null : this.status(quote.quoted_status);

        return { state: quote.state, quoted_status: quoted ?? null };
    }

    /** Forgets what the entity at `holder` holds, so that changes of it no longer reach `holder`. */
    #release(holder: string): void {
        for (const held of this.#holding.get(holder) ?? []) {
            const holders = this.#dependents.get(held);
            holders?.delete(holder);
            if (holders?.size === 0) this.#dependents.delete(held);
        }

        this.#holding.delete(holder);
    }

    /** Records that the entity at `key` is part of the one at `holder`. */
    #holds(key: string, holder: string): void {
        const holders = this.#dependents.get(key) ?? new Set();
        holders.add(holder);
        this.#dependents.set(key, holders);

        const held = this.#holding.get(holder) ?? new Set();
        held.add(key);
        this.#holding.set(holder, held);
    }

    /** Runs an add, then drops and tells once each key it changed, however deeply nested. */
    #batch<T>(add: () => T): T {
        this.#depth++;

        try {
            return add();
        } finally {
            if (--this.#depth === 0) {
                const keys = [...this.#pending];
                this.#pending.clear();
                this.#changed(keys);
            }
        }
    }

    /** Drops the rebuilt objects at `keys` and of what holds them, then tells their listeners. */
    #changed(keys: readonly string[]): void {
        const seen = new Set<string>();
        const visit = (key: string): void => {
            if (seen.has(key)) return;
            seen.add(key);

            this.#statusObjects.delete(key);
            for (const holder of this.#dependents.get(key) ?? []) visit(holder);
        };

        for (const key of keys) visit(key);
        for (const key of seen) this.#emit(key);
    }

    #emit(key: string): void {
        for (const fn of [...(this.#listeners.get(key) ?? [])]) fn();
    }
}
