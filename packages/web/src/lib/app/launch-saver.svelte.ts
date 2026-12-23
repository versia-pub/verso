/**
 * Saves what the next launch shows first, and deletes it once its account isn't the current one.
 * @module
 */
import { untrack } from "svelte";
import { feedName } from "../features/timeline/sources.ts";
import type { Session } from "../session/state.svelte.ts";
import { parentIdsOf } from "../store/parents.ts";
import type { StoreState } from "../store/state.svelte.ts";
import type { InstanceState } from "./instance.svelte.ts";
import type { LaunchStore } from "./launch-store.ts";
import type { LaunchRecord } from "./launch.ts";

const SAVE_AFTER = 2000;
const SAVED_STATUSES = 20;
const HOME = feedName({ kind: "home" });

/** What `LaunchSaver` works with. */
export type LaunchSaverOptions = {
    readonly store: LaunchStore;
    /** The app's version. */
    readonly version: string;
    readonly session: Pick<Session, "account" | "confirmed" | "currentId" | "loading">;
    readonly instance: Pick<InstanceState, "current" | "confirmed">;
    /** The current account's store, once it runs. */
    readonly accountStore: () => StoreState | undefined;
    /** The id of the current account as stored now, which another tab may have changed. */
    readonly storedId: () => string | undefined;
};

/** Keeps the saved launch up to date. Create it while a component initialises: it keeps effects. */
export class LaunchSaver {
    readonly #options: LaunchSaverOptions;
    /** The account the saved record may be of. */
    #owner: string | undefined;
    #timer: ReturnType<typeof setTimeout> | undefined;
    /** The last write or delete, which the next one waits for so that they land in order. */
    #last: Promise<void> = Promise.resolve();

    constructor(options: LaunchSaverOptions) {
        this.#options = options;
        this.#owner = options.storedId();

        $effect(() => {
            const { currentId, loading } = options.session;
            // Reads all that would be saved, so that a change to any of it runs this again.
            const record = this.#record();

            untrack(() => {
                // Until the first check ends, no current account only means it isn't known yet.
                if (!loading && currentId !== this.#owner) this.#delete(currentId);
                if (record !== undefined) {
                    this.#timer ??= setTimeout(() => this.#save(), SAVE_AFTER);
                }
            });
        });

        $effect(() => () => clearTimeout(this.#timer));
    }

    /** What to save now, or `undefined` while the server hasn't confirmed all of it. */
    #record(): LaunchRecord | undefined {
        const { session, instance, version, accountStore } = this.#options;
        const { account, confirmed, currentId } = session;
        if (account === undefined || !confirmed || account.id !== currentId) return undefined;
        if (instance.current === undefined || !instance.confirmed) return undefined;

        // Only a feed that exists, as this mustn't make or load one.
        const store = accountStore();
        const feed = store?.store.existingFeed(HOME);
        if (store === undefined || feed === undefined) return undefined;

        const home = store.view(HOME, feed);
        // A home that never loaded can still hold a post the viewer made.
        if (!home.loaded || home.cached || home.stale) return undefined;

        const ids = [...home.incoming, ...home.ids].slice(0, SAVED_STATUSES);
        const statuses = ids.flatMap((id) => store.status(id) ?? []);

        return {
            version,
            account,
            instance: instance.current,
            home: statuses,
            parents: parentIdsOf(statuses).flatMap((id) => store.status(id) ?? []),
        };
    }

    #save(): void {
        this.#timer = undefined;
        const record = this.#record();
        if (record === undefined) return;

        const { store, storedId } = this.#options;
        this.#queue(async () => {
            // Another tab may have logged out.
            if (storedId() === record.account.id) await store.set(record);
        });
    }

    #delete(currentId: string | undefined): void {
        this.#owner = currentId;
        clearTimeout(this.#timer);
        this.#timer = undefined;
        this.#queue(() => this.#options.store.delete());
    }

    #queue(write: () => Promise<void>): void {
        // Failures are ignored on purpose: the next launch is only slower.
        this.#last = this.#last.then(write).catch(() => undefined);
    }
}
