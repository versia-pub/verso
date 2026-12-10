/**
 * The store and connection of a signed-in account.
 * @module
 */
import { type Client, createClient, type Notification } from "../api/mod.ts";
import { StatusActions } from "../store/actions.ts";
import type { Feed } from "../store/feed.ts";
import { GROUPED_TYPES } from "../store/groups.ts";
import { StatusLookup } from "../store/lookup.ts";
import { StoreState } from "../store/state.svelte.ts";
import { Store } from "../store/store.ts";
import { LiveState } from "./state.svelte.ts";

/** An account's store and its open connection, with the home and notifications feeds subscribed. */
export type LiveAccount = {
    /** The client that makes requests as the account. */
    readonly client: Client;
    readonly store: StoreState;
    readonly live: LiveState;
    /** The feed of all notification groups. */
    readonly notifications: Feed;
    /** Favourites, boosts and bookmarks statuses as the account. */
    readonly actions: StatusActions;
    /** Fetches the statuses the store lacks. */
    readonly lookup: StatusLookup;
    /** Closes the connection. */
    readonly stop: () => void;
};

/**
 * Starts the connection of the account with `token`, to the streaming `url` if there is one.
 * Calls `onNotification` with each live notification that is new to the store, `onReconnect`
 * after each reconnect, and `onLookupError` when fetching the statuses it lacks fails.
 */
export const startAccount = (
    origin: string,
    token: string,
    url: string | undefined,
    onNotification: (notification: Notification) => void,
    onReconnect: () => void,
    onLookupError: (error: unknown) => void,
): LiveAccount => {
    const client = createClient(origin, { token });
    const store = new StoreState(new Store());
    const live = new LiveState({
        store: store.store,
        fetchGroup: (key) => client.groupedNotifications.get(key),
        connect: (subscribe) => client.streaming.connect({ subscribe, url }),
        onNotification,
        onReconnect,
    });

    const notifications = store.store.groupFeed(
        "notifications",
        async (query) =>
            (await client.groupedNotifications.list({
                ...query,
                grouped_types: GROUPED_TYPES,
                expand_accounts: "partial_avatars",
            })).body,
    );
    live.live.subscribe({ stream: "user" }, {
        statuses: store.store.feed(
            "home",
            async (query) => (await client.timelines.home(query)).items,
        ),
        notifications,
    });
    live.live.start();

    const actions = new StatusActions(store.store, client.statuses);

    const lookup = new StatusLookup(
        store.store,
        (ids) => client.statuses.getMany(ids),
        onLookupError,
    );

    return { client, store, live, notifications, actions, lookup, stop: () => live.live.close() };
};
