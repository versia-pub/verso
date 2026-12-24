/**
 * The store as the UI reads it: each read of an entity or feed updates what read it when it changes.
 * @module
 */
import { createSubscriber } from "svelte/reactivity";
import type {
    Account,
    GroupedNotificationsResults,
    NotificationGroup,
    PageQuery,
    PartialAccountWithAvatar,
    Relationship,
    Status,
} from "../api/mod.ts";
import type { Feed } from "./feed.ts";
import { accountKey, ACCOUNTS_KEY, feedKey, groupKey, relationshipKey, statusKey } from "./keys.ts";
import type { FeedOptions, Store } from "./store.ts";

/** A feed that updates what reads it. */
export class FeedState {
    readonly #feed: Feed;
    readonly #track: () => void;

    constructor(feed: Feed, track: () => void) {
        this.#feed = feed;
        this.#track = track;
    }

    /** What is shown, newest first. */
    get ids(): readonly string[] {
        this.#track();
        return this.#feed.ids;
    }

    /** What arrived live and isn't shown yet, newest first. */
    get incoming(): readonly string[] {
        this.#track();
        return this.#feed.incoming;
    }

    get loading(): boolean {
        this.#track();
        return this.#feed.loading;
    }

    /** Whether there is no older page. */
    get done(): boolean {
        this.#track();
        return this.#feed.done;
    }

    /** Whether the newest page has ever been shown, from the server or as saved. */
    get loaded(): boolean {
        this.#track();
        return this.#feed.loaded;
    }

    /** Whether a load of the newest page has ever finished, failed or not. */
    get settled(): boolean {
        this.#track();
        return this.#feed.settled;
    }

    /** Whether what is shown is only what was saved. */
    get cached(): boolean {
        this.#track();
        return this.#feed.cached;
    }

    /** The message of the last failure, until the next load starts. */
    get error(): string | undefined {
        this.#track();
        return this.#feed.error;
    }

    /** Whether to load the newest page again. */
    get stale(): boolean {
        this.#track();
        return this.#feed.stale;
    }

    /** Replaces what is shown with the newest page. */
    loadNewest(): Promise<void> {
        return this.#feed.loadNewest();
    }

    /** Gets the newest page quietly, and resolves to the message of what went wrong, if any. */
    refresh(): Promise<string | undefined> {
        return this.#feed.refresh();
    }

    /** Adds the page older than the last id. */
    loadOlder(): Promise<void> {
        return this.#feed.loadOlder();
    }

    /** Shows `id` at the front of what is shown. */
    prepend(id: string): void {
        this.#feed.prepend(id);
    }

    /** Moves what arrived live to the front of what is shown. */
    showIncoming(): void {
        this.#feed.showIncoming();
    }

    /** Drops `ids` from what is shown and from what is incoming. */
    remove(ids: readonly string[]): void {
        this.#feed.remove(ids);
    }

    /** Gets what came after the newest known id, as incoming. */
    catchUp(): Promise<void> {
        return this.#feed.catchUp();
    }

    /** Marks the feed as needing its newest page loaded again. */
    markStale(): void {
        this.#feed.markStale();
    }
}

/**
 * A store whose entities and feeds are reactive. Writes go to `store`. Its subscribers live as
 * long as the store, which never evicts.
 */
export class StoreState {
    readonly #subscribers = new Map<string, () => void>();
    readonly #feeds = new Map<string, FeedState>();

    constructor(readonly store: Store) {}

    /** The status, updating the reader when it or anything in it changes. */
    status(id: string): Status | undefined {
        this.#track(statusKey(id))();
        return this.store.status(id);
    }

    /** Whether the status is known to be gone, updating the reader when that changes. */
    missing(id: string): boolean {
        this.#track(statusKey(id))();
        return this.store.missing(id);
    }

    /** The account, updating the reader when it changes. */
    account(id: string): Account | undefined {
        this.#track(accountKey(id))();
        return this.store.account(id);
    }

    /** The account with the address `acct`, updating the reader when one is added or renamed. */
    accountByAcct(acct: string): Account | undefined {
        this.#track(ACCOUNTS_KEY)();
        return this.store.accountByAcct(acct);
    }

    /** The relationship with the account, updating the reader when it changes. */
    relationship(id: string): Relationship | undefined {
        this.#track(relationshipKey(id))();
        return this.store.relationship(id);
    }

    /** The account as far as it is known, updating the reader when it changes. */
    avatarAccount(id: string): PartialAccountWithAvatar | undefined {
        this.#track(accountKey(id))();
        return this.store.avatarAccount(id);
    }

    /** The notification group, updating the reader when it or anything it holds changes. */
    group(key: string): NotificationGroup | undefined {
        this.#track(groupKey(key))();
        return this.store.group(key);
    }

    /** The feed of statuses called `name`, made with `load` if there is none. */
    feed(
        name: string,
        load: (query: PageQuery) => Promise<readonly Status[]>,
        options?: FeedOptions,
    ): FeedState {
        return this.view(name, this.store.feed(name, load, options));
    }

    /** The feed of notification groups called `name`, made with `load` if there is none. */
    groupFeed(
        name: string,
        load: (query: PageQuery) => Promise<GroupedNotificationsResults>,
    ): FeedState {
        return this.view(name, this.store.groupFeed(name, load));
    }

    /** The reactive view of `feed`, which is the same `FeedState` each time for a `name`. */
    view(name: string, feed: Feed): FeedState {
        let state = this.#feeds.get(name);

        if (state === undefined) {
            state = new FeedState(feed, this.#track(feedKey(name)));
            this.#feeds.set(name, state);
        }

        return state;
    }

    #track(key: string): () => void {
        let subscribe = this.#subscribers.get(key);

        if (subscribe === undefined) {
            subscribe = createSubscriber((update) => this.store.listen(key, update));
            this.#subscribers.set(key, subscribe);
        }

        return subscribe;
    }
}
