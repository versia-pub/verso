/**
 * Reacting to a status with an emoji, shown at once and undone if the server refuses.
 * @module
 */
import type { Client, Status, StatusReaction } from "../api/mod.ts";
import type { Store } from "./store.ts";

/** The client calls reacting makes. */
export type ReactionApi = Pick<Client["statuses"], "react" | "unreact">;

/** An emoji to react with: a Unicode one, or a custom one by its shortcode, with its pictures. */
export type ReactionEmoji = Pick<StatusReaction, "name" | "url" | "static_url">;

/**
 * `status` with the viewer's reaction with `emoji` set to `on`, or `status` itself if it already
 * is. A reaction nobody else made goes to `at`, or the end.
 */
export const withMine = (
    status: Status,
    emoji: ReactionEmoji,
    on: boolean,
    at: number = status.reactions.length,
): Status => {
    const { name, url, static_url } = emoji;
    const entry = status.reactions.find((reaction) => reaction.name === name);
    if ((entry?.me ?? false) === on) return status;

    if (entry === undefined) {
        const added: StatusReaction = {
            name,
            count: 1,
            remote: false,
            me: true,
            ...(url !== undefined && { url }),
            ...(static_url !== undefined && { static_url }),
        };

        return { ...status, reactions: status.reactions.toSpliced(at, 0, added) };
    }

    const count = entry.count + (on ? 1 : -1);
    const reactions = count === 0
        ? status.reactions.filter((reaction) => reaction !== entry)
        : status.reactions.map((reaction) =>
            reaction === entry ? { ...entry, count, me: on } : reaction
        );

    return { ...status, reactions };
};

/** `status` with the reaction named `name` as `reply` has it, and the rest as they were. */
const settled = (status: Status, name: string, reply: Status): Status => {
    const answered = reply.reactions.find((reaction) => reaction.name === name);
    const at = status.reactions.findIndex((reaction) => reaction.name === name);
    if (answered === undefined) {
        const reactions = status.reactions.filter((reaction) => reaction.name !== name);

        return { ...status, reactions };
    }

    const reactions = at === -1
        ? [...status.reactions, answered]
        : status.reactions.with(at, answered);

    return { ...status, reactions };
};

/** Reacts to statuses in `store` through `api`. */
export class ReactionActions {
    readonly #store: Store;
    readonly #api: ReactionApi;
    readonly #inFlight = new Set<string>();

    constructor(store: Store, api: ReactionApi) {
        this.#store = store;
        this.#api = api;
    }

    /**
     * Sets the viewer's reaction on the status `id`, not a boost of it, unless one with this emoji
     * is being set. Rejects with the server's error after putting the reaction back.
     */
    async set(id: string, emoji: ReactionEmoji, on: boolean): Promise<void> {
        const current = this.#store.status(id);
        if (current === undefined) throw new Error(`The status ${id} isn't in the store`);

        const key = `${id}:${emoji.name}`;
        const optimistic = withMine(current, emoji, on);
        if (this.#inFlight.has(key) || optimistic === current) return;

        const at = current.reactions.findIndex((reaction) => reaction.name === emoji.name);
        const before = current.reactions[at];
        this.#inFlight.add(key);
        this.#store.addStatus(optimistic);

        try {
            const reply = await this.#api[on ? "react" : "unreact"](id, emoji.name);
            // The reply may predate other calls still in flight, so only this emoji is taken.
            const latest = this.#store.status(id);
            if (latest !== undefined) this.#store.addStatus(settled(latest, emoji.name, reply));
        } catch (thrown) {
            const latest = this.#store.status(id);
            if (latest !== undefined) {
                this.#store.addStatus(withMine(latest, before ?? emoji, !on, at));
            }

            throw thrown;
        } finally {
            this.#inFlight.delete(key);
        }
    }
}
