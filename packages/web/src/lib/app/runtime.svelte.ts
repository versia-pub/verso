/**
 * What runs for the current account, or for a signed-out visitor: the client, store and
 * connection the pages read.
 * @module
 */
import { untrack } from "svelte";
import type { Client, Instance } from "../api/mod.ts";
import { ListsState } from "../features/lists/lists-state.svelte.ts";
import { NotificationsState } from "../features/notifications/notifications.svelte.ts";
import { feedName } from "../features/timeline/sources.ts";
import { type LiveAccount, startAccount } from "../live/account.ts";
import { startGuest } from "../live/guest.ts";
import type { LiveContext } from "../live/live.ts";
import type { LiveState } from "../live/state.svelte.ts";
import type { Session } from "../session/state.svelte.ts";
import type { StatusActions } from "../store/actions.ts";
import type { StatusLookup } from "../store/lookup.ts";
import type { PollActions } from "../store/poll-actions.ts";
import type { ReactionActions } from "../store/reaction-actions.ts";
import type { RelationshipActions } from "../store/relationship-actions.ts";
import type { StoreState } from "../store/state.svelte.ts";
import type { SavedHome } from "./launch.ts";

/** What runs for an account. A signed-out visitor has no live, actions, notifications or lists. */
export type Services = {
    readonly client: Client;
    readonly store: StoreState;
    readonly lookup: StatusLookup;
    readonly live?: LiveState;
    readonly actions?: StatusActions;
    readonly polls?: PollActions;
    readonly reactions?: ReactionActions;
    readonly relationships?: RelationshipActions;
    readonly notifications?: NotificationsState;
    readonly lists?: ListsState;
};

/** What `Runtime` works with. */
export type RuntimeOptions = {
    /** The instance's origin. */
    readonly origin: string;
    readonly session: Session;
    /** The instance, once it has answered. */
    readonly instance: () => Instance | undefined;
    /** Called when fetching the statuses a store lacks fails. */
    readonly onLookupError: (error: unknown) => void;
    /** `LiveContext.delay` for an account's connection. */
    readonly delay?: LiveContext["delay"];
    /** The home statuses saved for the account, shown until the server answers. */
    readonly savedHome?: (accountId: string) => SavedHome | undefined;
    /** Start an account's store and connection. Tests replace it. */
    readonly startAccount?: typeof startAccount;
    /** Start a signed-out visitor's client and store. Tests replace it. */
    readonly startGuest?: typeof startGuest;
};

/** Services that are running, and how to stop them. */
type Running = { readonly services: Services; readonly stop: () => void };

const HOME = feedName({ kind: "home" });

/** Shows the saved home statuses, then asks for the newest ones. */
const launchHome = ({ store, lookup }: LiveAccount, { home, parents }: SavedHome): void => {
    store.store.seedFeed(HOME, home, parents);
    // The newest page brings the home statuses again, but not those they reply to.
    lookup.recheck(parents.map(({ id }) => id));
    void store.store.existingFeed(HOME)?.refresh();
};

/**
 * Starts the account with `token`, with its notifications kept up to date. Stopping it ends what
 * its connection reports later.
 */
const runAccount = (
    start: typeof startAccount,
    options: RuntimeOptions,
    token: string,
    url: string | undefined,
    requestCount: number,
    saved: SavedHome | undefined,
): Running => {
    let state: NotificationsState | undefined;
    const account = start(
        options.origin,
        token,
        url,
        (notification) => state?.notified(notification),
        () => state?.refreshUnread(),
        options.onLookupError,
        options.delay,
    );
    if (saved !== undefined) launchHome(account, saved);
    const notifications = new NotificationsState(
        account.client,
        account.store,
        account.notifications,
        requestCount,
    );
    state = notifications;
    const keepUpToDate = notifications.keepUpToDate(account.live.live);
    void notifications.start();

    return {
        services: {
            client: account.client,
            store: account.store,
            live: account.live,
            actions: account.actions,
            polls: account.polls,
            reactions: account.reactions,
            relationships: account.relationships,
            lookup: account.lookup,
            notifications,
            lists: new ListsState(account.client, account.store),
        },
        stop: () => {
            keepUpToDate();
            account.stop();
            state = undefined;
        },
    };
};

/**
 * Runs the current account's services, or a guest's when nobody is signed in. Create it while a
 * component initialises: it keeps an effect that follows the session.
 */
export class Runtime {
    readonly #options: RuntimeOptions;
    #current = $state.raw<Services>();

    // Only an account that the session holds and has stored may run, so its id and token go together.
    readonly #accountId = $derived.by(() => {
        const { account, currentId } = this.#options.session;

        return account !== undefined && account.id === currentId ? account.id : undefined;
    });
    readonly #token = $derived.by(() => this.#options.session.current?.token);
    readonly #guest = $derived.by(() => {
        const { loading, signedIn } = this.#options.session;

        return !loading && !signedIn;
    });

    constructor(options: RuntimeOptions) {
        this.#options = options;

        $effect(() => {
            const accountId = this.#accountId;
            const token = this.#token;
            const guest = this.#guest;

            // Starting reads reactive state, which mustn't restart what it started.
            const running = untrack((): Running | undefined => {
                if (accountId !== undefined && token !== undefined) {
                    return runAccount(
                        options.startAccount ?? startAccount,
                        options,
                        token,
                        options.instance()?.configuration.urls.streaming,
                        options.session.account?.source?.follow_requests_count ?? 0,
                        options.savedHome?.(accountId),
                    );
                }
                if (!guest) return undefined;

                const services = (options.startGuest ?? startGuest)(
                    options.origin,
                    options.onLookupError,
                );

                return { services, stop: () => {} };
            });

            this.#current = running?.services;

            return running?.stop;
        });

        // The live connection does this too, but it may never open.
        $effect(() => {
            const store = this.#current?.store.store;
            if (store === undefined || !this.#options.session.confirmed) return;

            untrack(() => void store.existingFeed(HOME)?.refreshCached());
        });

        // A check gives a newer account than the one its services started with.
        $effect(() => {
            const count = this.#options.session.account?.source?.follow_requests_count;
            if (count === undefined) return;

            untrack(() => this.#current?.notifications?.recountRequests(count));
        });
    }

    /** What runs now, if anything does. */
    get current(): Services | undefined {
        return this.#current;
    }
}
