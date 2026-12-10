/**
 * The accounts asking to follow the viewer, and answering them.
 * @module
 */
import type { Account, Notification, PageQuery } from "../../api/mod.ts";
import type { Feed } from "../../store/feed.ts";
import type { Store } from "../../store/store.ts";

/** A page of follow requests, like the client's `Page`. */
export type FollowRequestPage = {
    readonly items: readonly Account[];
    /** Whether there is an older page. */
    readonly hasNext: boolean;
    next(): Promise<FollowRequestPage | undefined>;
};

/** What `FollowRequests` works with. */
export type RequestsContext = {
    readonly list: (query: PageQuery) => Promise<FollowRequestPage>;
    readonly authorize: (id: string) => Promise<unknown>;
    readonly reject: (id: string) => Promise<unknown>;
    readonly store: Store;
    /** The notifications feed, which an answered request's notification is dropped from. */
    readonly feed?: Feed;
    /** How many requests there are, from the account's `source.follow_requests_count`. */
    readonly count: number;
    readonly onChange: () => void;
    /** Resolves when an answered request has been shown long enough to leave the list. A timer by default. */
    readonly hold?: () => Promise<void>;
};

/** How long an answered request stays listed, in milliseconds. */
const HOLD = 1000;

const wait = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, HOLD));

/** How the viewer answered a request. */
export type Outcome = "accepted" | "declined";

const messageOf = (error: unknown): string =>
    error instanceof Error ? error.message : String(error);

/** The follow requests of the viewer's account. Every change calls `onChange`. */
export class FollowRequests {
    readonly #context: RequestsContext;
    #ids: readonly string[] = [];
    #count: number;
    #page: FollowRequestPage | undefined;
    #loading: Promise<void> | undefined;
    #done = false;
    #error: string | undefined;
    readonly #pending = new Set<string>();
    readonly #outcomes = new Map<string, Outcome>();
    /** The answer each held request waits on, which a new request from the account cancels. */
    readonly #holds = new Map<string, symbol>();
    /** The accounts whose request is in `count`, so one is counted once until it is answered. */
    readonly #counted = new Set<string>();

    constructor(context: RequestsContext) {
        this.#context = context;
        this.#count = context.count;
    }

    /** The ids of the requesting accounts, in the order the server gives them, answered ones until their hold ends. */
    get ids(): readonly string[] {
        return this.#ids;
    }

    get loading(): boolean {
        return this.#loading !== undefined;
    }

    /** Whether there is no older page. */
    get done(): boolean {
        return this.#done;
    }

    /** The message of the last failed load, until the next load. */
    get error(): string | undefined {
        return this.#error;
    }

    /** How many requests there are, listed or not. */
    get count(): number {
        return this.#count;
    }

    /** Whether the server is answering the request of `id`. */
    pending(id: string): boolean {
        return this.#pending.has(id);
    }

    /** How the viewer answered the request of `id` here, if they did. */
    outcome(id: string): Outcome | undefined {
        return this.#outcomes.get(id);
    }

    /** Adds the next page, or the first. A call while one loads joins it. */
    loadMore(): Promise<void> {
        if (this.#done) return Promise.resolve();
        if (this.#loading !== undefined) return this.#loading;

        this.#error = undefined;
        this.#loading = this.#loadMore().finally(() => {
            this.#loading = undefined;
            this.#context.onChange();
        });
        this.#context.onChange();

        return this.#loading;
    }

    async #loadMore(): Promise<void> {
        try {
            const page = this.#page === undefined
                ? await this.#context.list({})
                : await this.#page.next();

            if (page === undefined) {
                this.#done = true;
                return;
            }

            // A request answered while this page loaded may still be in it.
            const fresh = page.items.filter(({ id }) => !this.#outcomes.has(id));
            for (const account of fresh) this.#context.store.addAccount(account);
            for (const { id } of fresh) this.#counted.add(id);
            this.#ids = [...new Set([...this.#ids, ...fresh.map(({ id }) => id)])];
            this.#page = page;
            this.#done = !page.hasNext;
        } catch (error) {
            this.#error = messageOf(error);
        }
    }

    /** Accepts the request of `id`. Rejects if the server refuses, leaving `error` alone. */
    accept(id: string): Promise<void> {
        return this.#answer(id, this.#context.authorize, "accepted");
    }

    /** Declines the request of `id`. Rejects if the server refuses, leaving `error` alone. */
    decline(id: string): Promise<void> {
        return this.#answer(id, this.#context.reject, "declined");
    }

    async #answer(
        id: string,
        call: (id: string) => Promise<unknown>,
        outcome: Outcome,
    ): Promise<void> {
        if (this.#pending.has(id) || this.#outcomes.has(id)) return;

        this.#pending.add(id);
        this.#context.onChange();

        try {
            await call(id);
        } catch (error) {
            this.#pending.delete(id);
            this.#context.onChange();
            throw error;
        }

        const hold = Symbol();
        this.#pending.delete(id);
        this.#count = Math.max(0, this.#count - 1);
        this.#outcomes.set(id, outcome);
        this.#holds.set(id, hold);
        this.#counted.delete(id);
        this.#context.onChange();

        void this.#release(id, hold, this.#notificationsOf(id));
    }

    /** After the hold, drops the notifications `keys` and the request of `id` unless it was asked again. */
    async #release(id: string, hold: symbol, keys: readonly string[]): Promise<void> {
        await (this.#context.hold ?? wait)();

        this.#context.feed?.remove(keys);
        if (this.#holds.get(id) === hold) {
            this.#holds.delete(id);
            this.#ids = this.#ids.filter((other) => other !== id);
        }

        this.#context.onChange();
    }

    /** The keys of the follow request groups from `id` in the notifications feed. */
    #notificationsOf(id: string): string[] {
        const { feed, store } = this.#context;
        if (feed === undefined) return [];

        return [...feed.ids, ...feed.incoming].filter((key) => {
            const group = store.group(key);

            return group?.type === "follow_request" && group.sample_account_ids[0] === id;
        });
    }

    /**
     * Counts a live notification of a follow request, and lists its account if the list is loaded.
     * A new request from an account that was answered shows again, even while that answer is held.
     */
    notified(notification: Notification): void {
        if (notification.type !== "follow_request") return;

        const { account } = notification;
        this.#outcomes.delete(account.id);
        this.#holds.delete(account.id);
        if (this.#counted.has(account.id)) return;

        this.#counted.add(account.id);
        this.#count++;
        if (this.#page !== undefined) {
            this.#context.store.addAccount(account);
            if (!this.#ids.includes(account.id)) this.#ids = [...this.#ids, account.id];
        }

        this.#context.onChange();
    }
}
