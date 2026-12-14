/**
 * Following, muting, blocking and noting an account, shown at once and undone if the server
 * refuses.
 * @module
 */
import type { Client, MuteOptions, Relationship } from "../api/mod.ts";
import type { Store } from "./store.ts";

/** The client calls the actions make. */
export type RelationshipApi = Pick<
    Client["accounts"],
    "follow" | "unfollow" | "mute" | "unmute" | "block" | "unblock" | "note"
>;

/** The calls that exclude each other: a second one of the same kind is ignored. */
type Kind = "follow" | "mute" | "note";

type Field = keyof Relationship;

/** The fields a reply is trusted for, so it can't undo what another pending call shows. */
const FOLLOW: readonly Field[] = [
    "following",
    "requested",
    "showing_reblogs",
    "notifying",
    "languages",
];
const BLOCK: readonly Field[] = ["blocking", "following", "requested"];
const MUTE: readonly Field[] = ["muting", "muting_notifications", "muting_expires_at"];
const NOTE: readonly Field[] = ["note"];

/** Changes the relationships of accounts in `store` through `api`. */
export class RelationshipActions {
    readonly #store: Store;
    readonly #api: RelationshipApi;
    readonly #inFlight = new Set<string>();

    constructor(store: Store, api: RelationshipApi) {
        this.#store = store;
        this.#api = api;
    }

    /**
     * Follows the account `id`, or asks to if it is locked. It also counts the viewer among its
     * followers at once. Does nothing while a follow, unfollow, block or unblock of it is being
     * made.
     */
    follow(id: string): Promise<void> {
        const locked = this.#store.account(id)?.locked ?? false;
        const patch = locked ? { requested: true } : { following: true };

        return this.#run("follow", id, patch, FOLLOW, () => this.#api.follow(id));
    }

    /** Stops following the account `id`, or withdraws the request to. */
    unfollow(id: string): Promise<void> {
        const patch = { following: false, requested: false };

        return this.#run("follow", id, patch, FOLLOW, () => this.#api.unfollow(id));
    }

    /** Mutes the account `id`. */
    mute(id: string, options?: MuteOptions): Promise<void> {
        return this.#run("mute", id, { muting: true }, MUTE, () => this.#api.mute(id, options));
    }

    /** Unmutes the account `id`. */
    unmute(id: string): Promise<void> {
        return this.#run("mute", id, { muting: false }, MUTE, () => this.#api.unmute(id));
    }

    /** Blocks the account `id`, which also ends the viewer's follow of it. */
    block(id: string): Promise<void> {
        const patch = { blocking: true, following: false, requested: false };

        return this.#run("follow", id, patch, BLOCK, () => this.#api.block(id));
    }

    /** Unblocks the account `id`. */
    unblock(id: string): Promise<void> {
        return this.#run("follow", id, { blocking: false }, BLOCK, () => this.#api.unblock(id));
    }

    /** Sets the viewer's private note about the account `id`. */
    note(id: string, comment: string): Promise<void> {
        return this.#run("note", id, { note: comment }, NOTE, () => this.#api.note(id, comment));
    }

    /**
     * Shows `patch` on the relationship of `id` and makes `call`, then stores the `owned` fields
     * of its reply. Puts the patched fields back if it rejects, and rethrows. If `owned` has
     * `following`, the account's followers count follows it.
     */
    async #run(
        kind: Kind,
        id: string,
        patch: Partial<Relationship>,
        owned: readonly Field[],
        call: () => Promise<Relationship>,
    ): Promise<void> {
        const current = this.#store.relationship(id);
        if (current === undefined) {
            throw new Error(`The relationship with ${id} isn't in the store`);
        }

        const key = `${kind}:${id}`;
        if (this.#inFlight.has(key)) return;

        const counts = owned.includes("following");
        const before = Object.fromEntries(
            Object.keys(patch).map((field) => [field, current[field as Field]]),
        ) as Partial<Relationship>;
        const was = Number(current.following);
        this.#inFlight.add(key);
        this.#store.addRelationship({ ...current, ...patch });
        let applied = counts
            ? this.#shift(id, Number(patch.following ?? current.following) - was)
            : 0;

        try {
            const reply = await call();
            const latest = this.#store.relationship(id) ?? reply;
            const fields = Object.fromEntries(owned.map((field) => [field, reply[field]]));
            this.#store.addRelationship({ ...latest, ...fields });
            if (counts) applied += this.#shift(id, Number(reply.following) - was - applied);
        } catch (thrown) {
            const latest = this.#store.relationship(id);
            if (latest !== undefined) this.#store.addRelationship({ ...latest, ...before });
            this.#shift(id, -applied);

            throw thrown;
        } finally {
            this.#inFlight.delete(key);
        }
    }

    /** Moves the followers count of the account `id` by `delta`, never below 0. Gives the move. */
    #shift(id: string, delta: number): number {
        const account = this.#store.account(id);
        if (account === undefined || delta === 0) return 0;

        const followers = Math.max(0, account.followers_count + delta);
        this.#store.addAccount({ ...account, followers_count: followers });

        return followers - account.followers_count;
    }
}
