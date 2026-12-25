/**
 * Everything one search found, for one account and one query. The tabs of its results share it.
 * @module
 */
import {
    type Account,
    ApiError,
    type Client,
    type PageQuery,
    type Status,
    type Tag,
} from "../../api/mod.ts";
import { type Page, PagedList } from "../../load/paged-list.svelte.ts";
import { LoadTask } from "../../load/task.svelte.ts";
import type { FeedState, StoreState } from "../../store/state.svelte.ts";
import { postPath } from "../../ui/status/post-path.ts";
import { FollowList } from "../profile/follow-list.svelte.ts";
import type { SearchText } from "./query.ts";

/** How many of a kind a signed-in viewer gets at a time. */
const PAGE = 20;
/** How many of a kind a visitor gets, who can't page. */
const VISITOR_PAGE = 40;
const MAX_OFFSET = 10_000;

/** Which results of one kind to ask for. */
type Window = { readonly limit: number; readonly offset?: number };

/** Gets the results of one kind that `get` gives, as pages by offset. */
const pagesOf = <T>(
    get: (window: Window) => Promise<readonly T[]>,
    signedIn: boolean,
): () => Promise<Page<T>> => {
    const at = async (offset: number): Promise<Page<T>> => {
        const items = await get(signedIn ? { limit: PAGE, offset } : { limit: VISITOR_PAGE });
        const next = offset + PAGE;
        const hasNext = signedIn && items.length >= PAGE && next <= MAX_OFFSET;

        return {
            items,
            hasNext,
            next: () => hasNext ? at(next) : Promise.resolve(undefined),
        };
    };

    return () => at(0);
};

/** Why the server refused the posts of a search. */
class Refusal {
    message = $state.raw<string>();
}

// A feed outlives its `SearchResults` and keeps the first loader, so the next one shares this.
const refusals = new WeakMap<FeedState, Refusal>();

/** Gets pages of the posts a search for `q` finds, and keeps a refusal of it in `refusal`. */
const postsLoader =
    (client: Pick<Client, "search">, q: string, refusal: Refusal) =>
    async (query: PageQuery): Promise<readonly Status[]> => {
        try {
            const { statuses } = await client.search({ ...query, q, type: "statuses" });
            refusal.message = undefined;

            return statuses;
        } catch (error) {
            if (!(error instanceof ApiError) || error.status !== 422) throw error;

            refusal.message = error.error;

            return [];
        }
    };

/** The feed of the posts a search for `q` finds, with its refusal. */
const postsOf = (
    { client, store }: Pick<SearchResultsOptions, "client" | "store">,
    q: string,
): { readonly feed: FeedState; readonly refusal: Refusal } => {
    const fresh = new Refusal();
    const feed = store.feed(`search:${q}`, postsLoader(client, q, fresh));
    const refusal = refusals.get(feed) ?? fresh;
    refusals.set(feed, refusal);

    return { feed, refusal };
};

/** How the first page of one kind went. */
type Outcome = "pending" | "failed" | "empty" | "found";

const outcomeOf = (count: number, arrived: boolean, error: string | undefined): Outcome => {
    if (count > 0) return "found";
    if (arrived) return "empty";

    return error === undefined ? "pending" : "failed";
};

const listFormat = new Intl.ListFormat("en-GB");

/** What `SearchResults` works with. */
export type SearchResultsOptions = {
    readonly client: Pick<Client, "search" | "accounts">;
    readonly store: Pick<StoreState, "store" | "feed">;
    readonly signedIn: boolean;
    /** What is searched for. */
    readonly found: SearchText;
};

/** The people, tags and posts of one search, and where its link goes. */
export class SearchResults {
    readonly #options: SearchResultsOptions;
    readonly #refusal: Refusal | undefined;
    #first: Promise<void> | undefined;
    #linkPath = $state.raw<string>();

    readonly people: FollowList;
    readonly tags: PagedList<Tag>;
    /** Undefined for a visitor, who can't search posts. */
    readonly posts: FeedState | undefined;
    /** Finds what a link names, for a signed-in viewer's search for a link. */
    readonly link: LoadTask | undefined;

    constructor(options: SearchResultsOptions) {
        this.#options = options;
        const { client, store, signedIn, found } = options;
        const { q } = found;
        const resolve = signedIn && found.kind === "address" ? true : undefined;

        this.people = new FollowList({
            list: pagesOf<Account>(
                async (window) =>
                    (await client.search({ q, type: "accounts", resolve, ...window })).accounts,
                signedIn,
            ),
            relationships: signedIn ? (ids) => client.accounts.relationships(ids) : undefined,
            store: store.store,
        });
        this.tags = new PagedList(
            pagesOf(
                async (window) =>
                    (await client.search({ q, type: "hashtags", ...window })).hashtags,
                signedIn,
            ),
        );

        if (signedIn) {
            const { feed, refusal } = postsOf(options, q);
            this.posts = feed;
            this.#refusal = refusal;
        }

        this.link = signedIn && found.kind === "link"
            ? new LoadTask(() => this.#followLink())
            : undefined;
    }

    /** What is searched for. */
    get found(): SearchText {
        return this.#options.found;
    }

    /** The server's message while it refuses to search posts for this, as for a bad date. */
    get refused(): string | undefined {
        return this.#refusal?.message;
    }

    /** The path in the app of what the link names, once `link` has found it. */
    get linkPath(): string | undefined {
        return this.#linkPath;
    }

    /** Whether nothing was found, once every kind has loaded. A refused search of posts counts. */
    get empty(): boolean {
        return this.#outcomes().every((outcome) => outcome === "empty");
    }

    /** Whether every kind failed to load. */
    get failed(): boolean {
        return this.#outcomes().every((outcome) => outcome === "failed");
    }

    /** Whether people and tags have their first page, or failed to get it. */
    get ready(): boolean {
        return this.#listed().every((outcome) => outcome !== "pending");
    }

    /** Whether every kind has its first page, or failed to get it. */
    get settled(): boolean {
        return this.#outcomes().every((outcome) => outcome !== "pending");
    }

    /** What a screen reader is told once every kind has settled. */
    get outcomeText(): string {
        const outcomes = this.#outcomes();
        const found = ["people", "tags", "posts"].filter((_, i) => outcomes[i] === "found");

        if (found.length > 0) return `Found ${listFormat.format(found)}`;
        if (this.refused !== undefined) return this.refused;

        return outcomes.includes("failed") ? "Couldn't search" : "Nothing found";
    }

    /**
     * Starts the first page of every kind that a tab hasn't loaded yet, once. Failed ones are then
     * retried one by one.
     */
    load(): Promise<void> {
        const [people, tags] = this.#listed();
        this.#first ??= Promise.all([
            people === "pending" ? this.people.loadMore() : undefined,
            tags === "pending" ? this.tags.loadMore() : undefined,
            this.posts?.loaded === false ? this.openPosts() : undefined,
            this.link?.run(),
        ]).then(() => undefined);

        return this.#first;
    }

    /** Loads the posts, or what they missed since they were loaded. */
    async openPosts(): Promise<void> {
        const { posts } = this;
        if (posts === undefined || posts.loading) return;

        // Not `catchUp`: a search gives the newest posts after `min_id`, not the next ones.
        await (posts.ids.length > 0 ? posts.refresh() : posts.loadNewest());
    }

    /** The outcomes of people and tags. */
    #listed(): readonly Outcome[] {
        const { people, tags } = this;

        return [
            outcomeOf(people.ids.length, people.done, people.error),
            outcomeOf(tags.items.length, tags.started, tags.error),
        ];
    }

    /** The outcomes of people, tags and, when signed in, posts. */
    #outcomes(): readonly Outcome[] {
        const { posts } = this;
        const listed = this.#listed();

        return posts === undefined
            ? listed
            : [...listed, outcomeOf(posts.ids.length, posts.loaded, posts.error)];
    }

    async #followLink(): Promise<void> {
        const { client, store, found } = this.#options;
        const { accounts: [account], statuses: [status] } = await client.search({
            q: found.q,
            resolve: true,
        });

        if (status !== undefined) {
            store.store.addStatus(status);
            this.#linkPath = postPath(status);
        } else if (account !== undefined) {
            store.store.addAccount(account);
            this.#linkPath = `/@${account.acct}`;
        }
    }
}
