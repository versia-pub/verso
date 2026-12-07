/**
 * Favouriting, boosting and bookmarking a status, shown at once and undone if the server refuses.
 * @module
 */
import type { Client, Status } from "../api/mod.ts";
import type { Store } from "./store.ts";

export type StatusAction = "favourite" | "boost" | "bookmark";

/** The client calls the actions make. */
export type ActionApi = Pick<
    Client["statuses"],
    "favourite" | "unfavourite" | "reblog" | "unreblog" | "bookmark" | "unbookmark"
>;

type Fields = {
    flag: "favourited" | "reblogged" | "bookmarked";
    count?: "favourites_count" | "reblogs_count";
};

const fields: Record<StatusAction, Fields> = {
    favourite: { flag: "favourited", count: "favourites_count" },
    boost: { flag: "reblogged", count: "reblogs_count" },
    bookmark: { flag: "bookmarked" },
};

/** Whether the viewer has made `action` on `status`. */
const actionOn = (status: Status, action: StatusAction): boolean =>
    status[fields[action].flag] ?? false;

/** The status an action on `status` is made to, and whether it is already on. */
export const actionTarget = (
    status: Status,
    action: StatusAction,
): { id: string; wasOn: boolean } => {
    const shown = status.reblog ?? status;

    return { id: shown.id, wasOn: actionOn(shown, action) };
};

/** The count the action keeps on `status`, or 0 if it keeps none. */
const countOf = (status: Status, action: StatusAction): number => {
    const { count } = fields[action];

    return count === undefined ? 0 : status[count];
};

/** `status` with the action set to `on` and its count moved by `delta`, never below 0. */
const shifted = (status: Status, action: StatusAction, on: boolean, delta: number): Status => {
    const { flag, count } = fields[action];
    const next = { ...status, [flag]: on };
    if (count !== undefined) next[count] = Math.max(0, status[count] + delta);

    return next;
};

/** Turns the actions of statuses in `store` on and off through `api`. */
export class StatusActions {
    readonly #store: Store;
    readonly #api: ActionApi;
    readonly #inFlight = new Set<string>();

    constructor(store: Store, api: ActionApi) {
        this.#store = store;
        this.#api = api;
    }

    /**
     * Turns `action` on or off for the status `id`, which is the one shown and not a boost of it.
     * Does nothing while the same action on it is still being made. Rejects with the server's
     * error after putting the status back. A reply for a status removed meanwhile is dropped.
     */
    async toggle(id: string, action: StatusAction): Promise<void> {
        const current = this.#store.status(id);
        if (current === undefined) throw new Error(`The status ${id} isn't in the store`);

        const key = `${action}:${id}`;
        if (this.#inFlight.has(key)) return;

        const was = actionOn(current, action);
        const optimistic = shifted(current, action, !was, was ? -1 : 1);
        const delta = countOf(optimistic, action) - countOf(current, action);
        this.#inFlight.add(key);
        this.#store.addStatus(optimistic);

        try {
            const reply = await this.#call(id, action, was);
            if (this.#store.status(id) !== undefined) this.#store.addStatus(reply);
        } catch (thrown) {
            const latest = this.#store.status(id);
            if (latest !== undefined) this.#store.addStatus(shifted(latest, action, was, -delta));

            throw thrown;
        } finally {
            this.#inFlight.delete(key);
        }
    }

    /** Asks the server to undo the action if `was` is on, and to make it otherwise. */
    #call(id: string, action: StatusAction, was: boolean): Promise<Status> {
        switch (action) {
            case "favourite":
                return was ? this.#api.unfavourite(id) : this.#api.favourite(id);
            case "boost":
                return was ? this.#api.unreblog(id) : this.#api.reblog(id);
            case "bookmark":
                return was ? this.#api.unbookmark(id) : this.#api.bookmark(id);
        }
    }
}
