/**
 * Loading a status together with the posts it replies to and the replies under it.
 * @module
 */
import { ApiError, type Client } from "../../api/mod.ts";
import type { Store } from "../../store/store.ts";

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

    try {
        const [status, context] = await Promise.all([
            statuses.get(id, { signal }),
            statuses.context(id, { signal }),
        ]);

        return {
            ancestors: store.addStatuses(context.ancestors),
            focal: store.addStatus(status),
            descendants: store.addStatuses(context.descendants),
        };
    } catch (error) {
        if (error instanceof ApiError && error.status === 404) return undefined;

        throw error;
    }
};

/** The ids of a thread's posts in reading order. */
export const threadIds = (thread: Thread): string[] => [
    ...thread.ancestors,
    thread.focal,
    ...thread.descendants,
];
