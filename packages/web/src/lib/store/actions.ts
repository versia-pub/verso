/**
 * Favouriting, boosting and bookmarking a status, shown at once and undone if the server refuses,
 * and deleting, pinning and muting the conversation of one once the server has.
 * @module
 */
import { ApiError, type Client, type Status } from "../api/mod.ts";
import type { Store } from "./store.ts";

export type StatusAction = "favourite" | "boost" | "bookmark";

/** The client calls the actions make. */
export type ActionApi = Pick<
    Client["statuses"],
    | "favourite"
    | "unfavourite"
    | "reblog"
    | "unreblog"
    | "bookmark"
    | "unbookmark"
    | "delete"
    | "mute"
    | "unmute"
    | "pin"
    | "unpin"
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

/**
 * Turns the actions of statuses in `store` on and off, pins them, mutes their conversations and
 * deletes them, through `api`.
 */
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
     * Does nothing if it already is, if the status is gone, or while the same action on it is
     * still being made. Rejects with the server's error after putting the status back. A reply
     * for a status removed meanwhile is dropped.
     */
    async set(id: string, action: StatusAction, on: boolean): Promise<void> {
        const current = this.#store.status(id);
        if (current === undefined || actionOn(current, action) === on) return;

        const key = `${action}:${id}`;
        if (this.#inFlight.has(key)) return;

        const was = !on;
        const optimistic = shifted(current, action, on, on ? 1 : -1);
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

    /**
     * Deletes the status `id` and, without `keepMedia`, its media, then removes it from the store.
     * A 404 counts as deleted, and any other error rejects. False, asking nothing, while one runs.
     */
    delete(id: string, { keepMedia = false } = {}): Promise<boolean> {
        return this.#once(`delete:${id}`, async () => {
            try {
                await this.#api.delete(id, keepMedia ? {} : { deleteMedia: true });
            } catch (thrown) {
                if (!(thrown instanceof ApiError) || thrown.status !== 404) throw thrown;
            }

            this.#store.removeStatus(id);
        });
    }

    /**
     * Mutes or unmutes the conversation of the status `id`, and stores whether the server says it
     * is muted. False, asking nothing, while one of them runs.
     */
    muteConversation(id: string, mute: boolean): Promise<boolean> {
        return this.#once(
            `mute:${id}`,
            async () => this.#keep(await this.#api[mute ? "mute" : "unmute"](id), "muted"),
        );
    }

    /**
     * Pins the status `id` to the viewer's profile or unpins it, and stores whether the server
     * says it is pinned. False, asking nothing, while one of them runs.
     */
    pin(id: string, pin: boolean): Promise<boolean> {
        return this.#once(
            `pin:${id}`,
            async () => this.#keep(await this.#api[pin ? "pin" : "unpin"](id), "pinned"),
        );
    }

    /** Runs `call` unless one of `key` is running, and tells whether it ran. */
    async #once(key: string, call: () => Promise<void>): Promise<boolean> {
        if (this.#inFlight.has(key)) return false;
        this.#inFlight.add(key);

        try {
            await call();
        } finally {
            this.#inFlight.delete(key);
        }

        return true;
    }

    /**
     * Takes `field` from a reply into the stored status, unless it has gone meanwhile. The rest of
     * the reply could undo what another call has shown since it was sent.
     */
    #keep(reply: Status, field: "muted" | "pinned"): void {
        const latest = this.#store.status(reply.id);
        if (latest !== undefined) this.#store.addStatus({ ...latest, [field]: reply[field] });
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
