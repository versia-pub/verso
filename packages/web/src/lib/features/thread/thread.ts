/**
 * Loading a status together with the posts it replies to and the replies under it.
 * @module
 */
import type { Client, Status } from "../../api/mod.ts";
import { ifFound } from "../../errors.ts";
import type { PageProblem } from "../../load/page-load.svelte.ts";
import type { Store } from "../../store/store.ts";
import { parentDeleted } from "../../ui/status/thread.ts";

/** The posts of a thread, as ids in the store. */
export type Thread = {
    /** What the status replies to, oldest first. */
    readonly ancestors: readonly string[];
    readonly focal: string;
    /** The replies under the status, each followed by the replies under it. */
    readonly descendants: readonly string[];
};

/** Gets the status `id` and its thread into `store`. Undefined when the viewer can't see it. */
export const loadThread = async (
    client: Pick<Client, "statuses">,
    store: Pick<Store, "addStatus" | "addStatuses">,
    id: string,
    signal?: AbortSignal,
): Promise<Thread | undefined> => {
    const { statuses } = client;

    const found = await ifFound(Promise.all([
        statuses.get(id, { signal }),
        statuses.context(id, { signal }),
    ]));
    if (found === undefined) return undefined;

    const [status, context] = found;

    return {
        ancestors: store.addStatuses(context.ancestors),
        focal: store.addStatus(status),
        descendants: store.addStatuses(context.descendants),
    };
};

type Reply = Pick<Status, "id" | "in_reply_to_id" | "created_at">;

/**
 * `posts`, the opened post and the replies under it, with those of `extra` they lack: each after
 * everything under its parent, oldest first. One whose parent isn't there is left out.
 */
export const withReplies = <T extends Reply>(posts: readonly T[], extra: readonly T[]): T[] => {
    const all = [...posts];
    const left = extra.toSorted((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
    const at = (id: string | null): number => all.findIndex((post) => post.id === id);

    // Looks again after each one, as it may be the parent of an older one.
    for (;;) {
        const next = left.findIndex((reply) => at(reply.in_reply_to_id) !== -1);
        if (next === -1) return all;

        const [reply] = left.splice(next, 1);
        if (at(reply.id) !== -1) continue;

        const under = new Set([reply.in_reply_to_id]);
        let end = at(reply.in_reply_to_id) + 1;
        while (end < all.length && under.has(all[end].in_reply_to_id)) under.add(all[end++].id);
        all.splice(end, 0, reply);
    }
};

/** The most posts above the opened one that the server sends. */
export const ANCESTORS_MAX = 40;

type Parented = Pick<Status, "id" | "in_reply_to_id" | "in_reply_to_account_id">;

/**
 * For each of `posts`, the ancestors and then the opened post, whether the post it replies to is
 * missing above it. Nothing is missing above the first of as many ancestors as the server sends.
 */
export const gapsAbove = (posts: readonly Parented[]): boolean[] =>
    posts.map((post, i) => {
        if (i === 0 && posts.length > ANCESTORS_MAX) return false;

        return parentDeleted(post) ||
            (post.in_reply_to_id !== null && post.in_reply_to_id !== posts[i - 1]?.id);
    });

/** How many threads each store keeps for going back to. */
export const THREADS_KEPT = 100;

const threads = new WeakMap<object, Map<string, Thread>>();

/** Keeps `thread` with `store`, so its page can show it again at once. The oldest is dropped. */
export const cacheThread = (store: object, thread: Thread): void => {
    const kept = threads.get(store) ?? new Map<string, Thread>();
    threads.set(store, kept);

    kept.delete(thread.focal);
    kept.set(thread.focal, thread);
    if (kept.size > THREADS_KEPT) kept.delete(kept.keys().next().value ?? "");
};

/** The thread of `id` kept with `store`. */
export const cachedThread = (store: object, id: string): Thread | undefined =>
    threads.get(store)?.get(id);

/** What a post's page shows, which also says whether the replies are still on their way. */
export type Phase =
    | "missing"
    | "post-loading"
    | "post-failed"
    | "replies-loading"
    | "replies-failed"
    | "ready";

/**
 * The posts to show for `id`: its loaded thread, else the cached status alone, else nothing.
 * A thread loaded for another id is never shown.
 */
export const shownThread = (
    id: string,
    loaded: Thread | undefined,
    cached: boolean,
): Thread | undefined => {
    if (loaded?.focal === id) return loaded;

    return cached ? { ancestors: [], focal: id, descendants: [] } : undefined;
};

/** How many placeholder rows stand for the replies on their way to a post with `replies` of them. */
export const replyPlaceholders = (replies: number): number => Math.max(0, Math.min(replies, 3));

/** What the page says while it waits in `phase`. */
export const phaseMessage = (phase: Phase | "failed" | "login"): string | undefined => {
    if (phase === "post-loading") return "Loading post…";
    if (phase === "replies-loading") return "Loading replies…";

    return undefined;
};

/** The state of the page of `id`. A problem found for another id is ignored. */
export const phaseOf = (
    id: string,
    loaded: Thread | undefined,
    cached: boolean,
    problem: PageProblem<string> | undefined,
): Phase => {
    const found = problem?.key === id ? problem.kind : undefined;
    if (found === "missing") return "missing";
    if (loaded?.focal === id) return "ready";

    if (found === "failed") return cached ? "replies-failed" : "post-failed";

    return cached ? "replies-loading" : "post-loading";
};
