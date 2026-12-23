/**
 * The posts that replies answer, which a page of a feed waits a moment for before it shows.
 * @module
 */
import type { Status } from "../api/mod.ts";

// Past this, holding back the whole page is worse than a parent that opens late.
const PATIENCE = 500;

/** Fetches the statuses of `ids` that the store lacks, and resolves once it has tried. */
export type LoadStatuses = (ids: readonly string[]) => Promise<void>;

/** The ids of the statuses that `statuses`, or what they boost, reply to, each once. */
export const parentIdsOf = (statuses: readonly Status[]): string[] => [
    ...new Set(statuses.flatMap((status) => (status.reblog ?? status).in_reply_to_id ?? [])),
];

/** Fetches the parents of `statuses` with `load`, and waits for them 500 ms at most. */
export const awaitParents = async (
    statuses: readonly Status[],
    load: LoadStatuses,
): Promise<void> => {
    const ids = parentIdsOf(statuses);
    if (ids.length === 0) return;

    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, PATIENCE);
    });

    try {
        await Promise.race([load(ids), late]);
    } finally {
        clearTimeout(timer);
    }
};
