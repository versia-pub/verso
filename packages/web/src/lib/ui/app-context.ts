/**
 * What the layout shares with the pages below it.
 * @module
 */
import { getContext, setContext } from "svelte";
import type { Client, Instance } from "../api/mod.ts";
import type { Outbox } from "../app/outbox.svelte.ts";
import type { ComposerTarget } from "../features/compose/target.ts";
import type { EmojiState } from "../features/emoji/emoji-state.svelte.ts";
import type { HistoryTarget } from "../features/history/history.ts";
import type { ListTarget } from "../features/lists/list-target.ts";
import type { ListsState } from "../features/lists/lists-state.svelte.ts";
import type { NotificationsState } from "../features/notifications/notifications.svelte.ts";
import type { ReportTarget } from "../features/report/report.ts";
import type { SearchState } from "../features/search/search-state.svelte.ts";
import type { Live } from "../live/live.svelte.ts";
import type { Preferences } from "../session/preferences/state.svelte.ts";
import type { Session } from "../session/state.svelte.ts";
import type { StatusActions } from "../store/actions.ts";
import type { StatusLookup } from "../store/lookup.ts";
import type { PollActions } from "../store/poll-actions.ts";
import type { ReactionActions } from "../store/reaction-actions.ts";
import type { RelationshipActions } from "../store/relationship-actions.ts";
import type { StoreState } from "../store/state.svelte.ts";
import type { Toasts } from "./toasts.ts";

/** A button at the end of the phone top bar, a plus. */
export type TopBarAction = {
    readonly label: string;
    readonly onclick: () => void;
};

/**
 * What a page asks the phone top bar to show: a titled bar, the timeline on the page, or the search
 * field.
 */
export type PageTopBarContent =
    | {
        readonly title: string;
        readonly back?: string;
        readonly action?: TopBarAction;
        readonly timeline?: never;
        readonly results?: never;
    }
    | {
        readonly timeline: string;
        /** Whether the viewer may search from it. */
        readonly search?: boolean;
        readonly title?: never;
        readonly back?: never;
        readonly results?: never;
    }
    | {
        readonly results: true;
        readonly title?: never;
        readonly back?: never;
        readonly timeline?: never;
    };

/** The session, the instance, the store and the live connection, which are read as they change. */
export type App = {
    readonly session: Session;
    /** The instance, as saved or as the server sent it. */
    readonly instance: Instance | undefined;
    /** Makes requests as the current account once it is known, or with no token when signed out. */
    readonly client: Client | undefined;
    /** The current account's store once it is known, or a signed-out visitor's. */
    readonly store: StoreState | undefined;
    /** The current account's live connection, once the account is known. None when signed out. */
    readonly live: Live | undefined;
    /** The current account's unread count, follow requests and mentions, once it is known. */
    readonly notifications: NotificationsState | undefined;
    /** The current account's lists, once it is known. None when signed out. */
    readonly lists: ListsState | undefined;
    /** What the current account may do to a status, once the account is known. */
    readonly actions: StatusActions | undefined;
    /** How the current account votes in polls, once the account is known. */
    readonly polls: PollActions | undefined;
    /** How the current account reacts to statuses, once the account is known. */
    readonly reactions: ReactionActions | undefined;
    /** The skin tone, recent emoji and catalog of the current account. */
    readonly emoji: EmojiState;
    /** What the current account may do to another account's relationship, once it is known. */
    readonly relationships: RelationshipActions | undefined;
    /** Fetches the statuses the store lacks, once the account is known or for a signed-out visitor. */
    readonly lookup: StatusLookup | undefined;
    /** What went wrong, as the shell's banner shows it. */
    readonly errors: readonly AppError[];
    /** The messages shown over the page. */
    readonly toasts: Toasts;
    /** The full composer, which the layout shows over the page. */
    readonly composer: ComposerOpener;
    /** The dialog that reports an account to the moderators, which the layout shows over the page. */
    readonly report: { open(target: ReportTarget): void };
    /** The dialog that shows what a post said before each edit, which the layout shows over the page. */
    readonly history: { open(target: HistoryTarget): void };
    /** The dialog that makes, changes and deletes a list, which the layout shows over the page. */
    readonly listEditor: { open(target: ListTarget): void };
    /** The posts being sent or failed. */
    readonly outbox: Outbox;
    /** What the search field holds. */
    readonly search: SearchState;
    /** The viewer's settings, from this device and their account. */
    readonly preferences: Preferences;
    /** What the page asks the phone top bar to show. */
    readonly topBar: { current: PageTopBarContent | undefined };
    /** The refresh the page below offers, which resolves to the message of what went wrong. */
    readonly refresh: { current: (() => Promise<string | undefined>) | undefined };
};

/** Opens the full composer. */
export type ComposerOpener = {
    /** Shows the composer for `target`, in place of one that is already open. */
    open(target?: ComposerTarget): void;
    /** Whether one is open, for a caller that shouldn't replace it. */
    readonly isOpen: boolean;
    /** How many times it has closed, so a composer that replaced it can read the draft it saved. */
    readonly closes: number;
};

/** Something that went wrong, shown above the page. */
export type AppError = {
    /** Tells it apart from the other errors shown. */
    readonly id: string;
    readonly message: string;
    /** `danger` for a failure, or none for a calm notice. */
    readonly tone?: "danger";
    /** Tries again, if that may help. */
    readonly retry?: () => void;
    /** Whether a retry is running, so Retry keeps its focus but does nothing. */
    readonly busy?: boolean;
};

const key = Symbol("app");

/** Makes `app` available to every component below the caller. */
export const provideApp = (app: App): void => {
    setContext(key, app);
};

/** The app the layout provided. */
export const useApp = (): App => {
    const app = getContext<App | undefined>(key);
    if (app === undefined) throw new Error("useApp needs the layout's provideApp");

    return app;
};
