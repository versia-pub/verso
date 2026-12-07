/**
 * A cache of one signed-in account's statuses, accounts and notifications, each held once, and the
 * feeds that list them. It is thrown away when the account changes.
 * @module
 */
import type { Account, Notification, PageQuery, Quote, ShallowQuote, Status } from "../api/mod.ts";
import { Feed } from "./feed.ts";

/** A full quote with its status given by id. */
type StoredQuote = { readonly state: Quote["state"]; readonly quoted_status: string | null };

/** A status with its account, boosted status and quoted status given by id. */
type StoredStatus = Omit<Status, "account" | "reblog" | "quote"> & {
    readonly account: string;
    readonly reblog: string | null;
    readonly quote?: StoredQuote | ShallowQuote | null;
};

/** A notification with its account and status given by id. */
type StoredNotification = Omit<Notification, "account" | "status"> & {
    readonly account: string;
    readonly status?: string;
};

/** Whether two stored entities have the same data. */
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * The keys to listen to are `status:<id>`, `account:<id>`, `notification:<id>` and `feed:<name>`.
 * A status or notification changes with the account and statuses it holds.
 */
export class Store {
    readonly #statuses = new Map<string, StoredStatus>();
    readonly #accounts = new Map<string, Account>();
    readonly #notifications = new Map<string, StoredNotification>();
    /** The rebuilt objects, by key, until something they hold changes. */
    readonly #statusObjects = new Map<string, Status>();
    readonly #notificationObjects = new Map<string, Notification>();
    /** The keys of what holds the entity at a key, which change when it does. */
    readonly #dependents = new Map<string, Set<string>>();
    /** The keys of what the entity at a key holds, the other way round from `#dependents`. */
    readonly #holding = new Map<string, Set<string>>();
    /** The keys changed during the add in progress, and how many adds are nested in it. */
    readonly #pending = new Set<string>();
    #depth = 0;
    readonly #listeners = new Map<string, Set<() => void>>();
    readonly #feeds = new Map<string, Feed>();

    /** Stores `account`, and tells its listeners if it differs from the stored one. */
    addAccount(account: Account): string {
        return this.#batch(() => this.#addAccount(account));
    }

    #addAccount(account: Account): string {
        const stored = this.#accounts.get(account.id);

        if (stored === undefined || !same(stored, account)) {
            this.#accounts.set(account.id, account);
            this.#pending.add(`account:${account.id}`);
        }

        return account.id;
    }

    /** Stores `status` with its account, boosted status and quoted status, and gives its id. */
    addStatus(status: Status): string {
        return this.#batch(() => this.#addStatus(status));
    }

    #addStatus(status: Status): string {
        const { account, reblog, quote, ...rest } = status;
        const key = `status:${status.id}`;
        this.#addAccount(account);
        this.#holds(`account:${account.id}`, key);

        const reblogId = reblog === null ? null : this.#addStatus(reblog);
        if (reblogId !== null) this.#holds(`status:${reblogId}`, key);

        let storedQuote: StoredStatus["quote"];
        if (quote !== undefined && quote !== null && "quoted_status" in quote) {
            const quoted = quote.quoted_status === null
                ? null
                : this.#addStatus(quote.quoted_status);
            if (quoted !== null) this.#holds(`status:${quoted}`, key);
            storedQuote = { state: quote.state, quoted_status: quoted };
        } else {
            storedQuote = quote;
        }

        const stored: StoredStatus = {
            ...rest,
            account: account.id,
            reblog: reblogId,
            ...(storedQuote === undefined ? {} : { quote: storedQuote }),
        };
        const before = this.#statuses.get(status.id);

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

    /** Stores `notification` with its account and status, and gives its id. */
    addNotification(notification: Notification): string {
        return this.#batch(() => this.#addNotification(notification));
    }

    #addNotification(notification: Notification): string {
        const { account, status, ...rest } = notification;
        const key = `notification:${notification.id}`;
        this.#addAccount(account);
        this.#holds(`account:${account.id}`, key);

        const statusId = status === undefined ? undefined : this.#addStatus(status);
        if (statusId !== undefined) this.#holds(`status:${statusId}`, key);

        const stored: StoredNotification = {
            ...rest,
            account: account.id,
            ...(statusId === undefined ? {} : { status: statusId }),
        };
        const before = this.#notifications.get(notification.id);

        if (before === undefined || !same(before, stored)) {
            this.#notifications.set(notification.id, stored);
            this.#pending.add(key);
        }

        return notification.id;
    }

    /** The account as the server sent it. */
    account(id: string): Account | undefined {
        return this.#accounts.get(id);
    }

    /** The status with its account, boosted status and quoted status in it, as the server sent it. */
    status(id: string): Status | undefined {
        const key = `status:${id}`;
        const built = this.#statusObjects.get(key);
        if (built !== undefined) return built;

        const stored = this.#statuses.get(id);
        if (stored === undefined) return undefined;

        const { account, reblog, quote, ...rest } = stored;
        const object: Status = {
            ...rest,
            account: this.#accountOf(account),
            reblog: reblog === null ? null : (this.status(reblog) ?? null),
            ...(quote === undefined ? {} : { quote: this.#quoteOf(quote) }),
        };
        this.#statusObjects.set(key, object);

        return object;
    }

    /** The notification with its account and status in it, as the server sent it. */
    notification(id: string): Notification | undefined {
        const key = `notification:${id}`;
        const built = this.#notificationObjects.get(key);
        if (built !== undefined) return built;

        const stored = this.#notifications.get(id);
        if (stored === undefined) return undefined;

        const { account, status, ...rest } = stored;
        const shown = status === undefined ? undefined : this.status(status);
        const object: Notification = {
            ...rest,
            account: this.#accountOf(account),
            ...(shown === undefined ? {} : { status: shown }),
        };
        this.#notificationObjects.set(key, object);

        return object;
    }

    /** Drops the status and the statuses that boost it, from the store and from the feeds. */
    removeStatus(id: string): void {
        const key = `status:${id}`;
        const boosts = [...(this.#dependents.get(key) ?? [])]
            .filter((dependent) => dependent.startsWith("status:"))
            .map((dependent) => dependent.slice("status:".length))
            .filter((boost) => this.#statuses.get(boost)?.reblog === id);
        const ids = [id, ...boosts];

        for (const removed of ids) this.#statuses.delete(removed);
        for (const feed of this.#feeds.values()) {
            if (feed.kind === "status") feed.remove(ids);
        }

        const keys = ids.map((removed) => `status:${removed}`);
        this.#changed(keys);

        for (const removed of keys) {
            for (const held of this.#holding.get(removed) ?? []) {
                const holders = this.#dependents.get(held);
                holders?.delete(removed);
                if (holders?.size === 0) this.#dependents.delete(held);
            }

            this.#holding.delete(removed);
            this.#dependents.delete(removed);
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
    feed(name: string, load: (query: PageQuery) => Promise<readonly Status[]>): Feed {
        return this.#feed(name, "status", async (query) => this.addStatuses(await load(query)));
    }

    /** The feed of notifications called `name`, made with `load` if there is none. */
    notificationFeed(
        name: string,
        load: (query: PageQuery) => Promise<readonly Notification[]>,
    ): Feed {
        return this.#feed(
            name,
            "notification",
            async (query) => (await load(query)).map((item) => this.addNotification(item)),
        );
    }

    #feed(name: string, kind: Feed["kind"], load: (query: PageQuery) => Promise<string[]>): Feed {
        let feed = this.#feeds.get(name);
        if (feed !== undefined && feed.kind !== kind) {
            throw new Error(`The feed ${name} holds ${feed.kind} ids, not ${kind} ids`);
        }

        if (feed === undefined) {
            feed = new Feed(kind, load, () => this.#emit(`feed:${name}`));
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
            this.#notificationObjects.delete(key);
            for (const holder of this.#dependents.get(key) ?? []) visit(holder);
        };

        for (const key of keys) visit(key);
        for (const key of seen) this.#emit(key);
    }

    #emit(key: string): void {
        for (const fn of [...(this.#listeners.get(key) ?? [])]) fn();
    }
}
