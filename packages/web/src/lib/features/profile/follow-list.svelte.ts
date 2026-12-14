/**
 * The accounts that follow an account, or that it follows, paged by the server's own cursor.
 * @module
 */
import type { Account, PageQuery, Relationship } from "../../api/mod.ts";
import { LoadTask } from "../../load/task.svelte.ts";
import { type Page, PagedList } from "../../load/paged-list.svelte.ts";
import type { Store } from "../../store/store.ts";

/** What a `FollowList` works with. */
export type FollowListApi = {
    readonly list: (query: PageQuery) => Promise<Page<Account>>;
    /** The viewer's relationships with accounts. Absent when signed out. */
    readonly relationships?: (ids: readonly string[]) => Promise<readonly Relationship[]>;
    readonly store: Store;
};

/** One side of an account's follows. */
export class FollowList {
    readonly #api: FollowListApi;
    readonly #list: PagedList<Account>;
    #running = $state.raw<Promise<void>>();
    readonly #ids: readonly string[];
    /** The listed ids whose relationships haven't been fetched. */
    readonly #unrelated = new Set<string>();

    /**
     * Fetches the relationships of the listed accounts that lack them, and shows whether that
     * failed. Undefined when the api has no relationships call. Run it again to retry.
     */
    readonly relationships: LoadTask | undefined;

    constructor(api: FollowListApi) {
        this.#api = api;
        this.#list = new PagedList(() => api.list({}), (accounts) => {
            for (const account of accounts) {
                api.store.addAccount(account);
                this.#unrelated.add(account.id);
            }

            return accounts;
        });

        this.#ids = $derived(this.#list.items.map(({ id }) => id));

        const { relationships } = api;
        this.relationships = relationships === undefined
            ? undefined
            : new LoadTask(() => this.#fetchRelationships(relationships));
    }

    /** The ids of the listed accounts, in the order the server gives them. */
    get ids(): readonly string[] {
        return this.#ids;
    }

    /** Whether a page, and the relationships of its accounts, are loading. */
    get loading(): boolean {
        return this.#running !== undefined;
    }

    /** Whether there is no older page. */
    get done(): boolean {
        return this.#list.done;
    }

    /** The message of the last failed load, until the next load. */
    get error(): string | undefined {
        return this.#list.error;
    }

    /** Adds the next page, or the first. A call while one loads joins it. */
    loadMore(): Promise<void> {
        if (this.done) return Promise.resolve();

        this.#running ??= this.#load().finally(() => {
            this.#running = undefined;
        });

        return this.#running;
    }

    async #load(): Promise<void> {
        await this.#list.loadMore();
        if (this.error === undefined) await this.#relate();
    }

    async #fetchRelationships(
        fetch: (ids: readonly string[]) => Promise<readonly Relationship[]>,
    ): Promise<void> {
        const ids = [...this.#unrelated];
        if (ids.length === 0) return;

        this.#api.store.addRelationships(await fetch(ids));
        for (const id of ids) this.#unrelated.delete(id);
    }

    async #relate(): Promise<void> {
        const task = this.relationships;
        if (task === undefined) return;

        // A run joins one in flight, which may not have the new ids.
        do await task.run(); while (this.#unrelated.size > 0 && task.status !== "failed");
    }
}
