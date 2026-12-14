/**
 * The accounts that follow an account, or that it follows, paged by the server's own cursor.
 * @module
 */
import type { Account, PageQuery, Relationship } from "../../api/mod.ts";
import { messageOf } from "../../errors.ts";
import type { Store } from "../../store/store.ts";

/** A page of accounts, like the client's `Page`. */
export type FollowPage = {
    readonly items: readonly Account[];
    /** Whether there is an older page. */
    readonly hasNext: boolean;
    next(): Promise<FollowPage | undefined>;
};

/** What a `FollowList` works with. */
export type FollowListApi = {
    readonly list: (query: PageQuery) => Promise<FollowPage>;
    /** The viewer's relationships with accounts. Absent when signed out. */
    readonly relationships?: (ids: readonly string[]) => Promise<readonly Relationship[]>;
    readonly store: Store;
};

/** One side of an account's follows. */
export class FollowList {
    readonly #api: FollowListApi;
    #page: FollowPage | undefined;
    #loading: Promise<void> | undefined;

    /** The ids of the listed accounts, in the order the server gives them. */
    ids = $state.raw<readonly string[]>([]);
    loading = $state(false);
    /** Whether there is no older page. */
    done = $state(false);
    /** The message of the last failed load, until the next load. */
    error = $state.raw<string | undefined>(undefined);

    constructor(api: FollowListApi) {
        this.#api = api;
    }

    /** Adds the next page, or the first. A call while one loads joins it. */
    loadMore(): Promise<void> {
        if (this.done) return Promise.resolve();
        if (this.#loading !== undefined) return this.#loading;

        this.error = undefined;
        this.loading = true;
        this.#loading = this.#load().finally(() => {
            this.#loading = undefined;
            this.loading = false;
        });

        return this.#loading;
    }

    async #load(): Promise<void> {
        try {
            const page = this.#page === undefined
                ? await this.#api.list({})
                : await this.#page.next();

            if (page === undefined) {
                this.done = true;
                return;
            }

            for (const account of page.items) this.#api.store.addAccount(account);
            this.ids = [...new Set([...this.ids, ...page.items.map(({ id }) => id)])];
            this.#page = page;
            this.done = !page.hasNext;

            await this.#relate(page.items);
        } catch (error) {
            this.error = messageOf(error);
        }
    }

    async #relate(items: readonly Account[]): Promise<void> {
        if (this.#api.relationships === undefined || items.length === 0) return;

        try {
            this.#api.store.addRelationships(
                await this.#api.relationships(items.map(({ id }) => id)),
            );
        } catch {
            // The rows stay listed and show no follow button.
        }
    }
}
