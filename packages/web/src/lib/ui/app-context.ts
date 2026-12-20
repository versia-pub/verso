/**
 * What the layout shares with the pages below it.
 * @module
 */
import { getContext, setContext } from "svelte";
import type { Client, Instance, Status } from "../api/mod.ts";
import type { NotificationsState } from "../features/notifications/notifications.svelte.ts";
import type { LiveState } from "../live/state.svelte.ts";
import type { Preferences } from "../session/preferences/state.svelte.ts";
import type { Session } from "../session/state.svelte.ts";
import type { StatusActions } from "../store/actions.ts";
import type { StatusLookup } from "../store/lookup.ts";
import type { RelationshipActions } from "../store/relationship-actions.ts";
import type { StoreState } from "../store/state.svelte.ts";
import type { ToastsState } from "./toasts.svelte.ts";

/** The session, the instance, the store and the live connection, which are read as they change. */
export type App = {
    readonly session: Session;
    /** The instance, once it has answered. */
    readonly instance: Instance | undefined;
    /** Makes requests as the current account once it is checked, or with no token when signed out. */
    readonly client: Client | undefined;
    /** The current account's store once it is checked, or a signed-out visitor's. */
    readonly store: StoreState | undefined;
    /** The current account's live connection, once the account is checked. None when signed out. */
    readonly live: LiveState | undefined;
    /** The current account's unread count, follow requests and mentions, once it is checked. */
    readonly notifications: NotificationsState | undefined;
    /** What the current account may do to a status, once the account is checked. */
    readonly actions: StatusActions | undefined;
    /** What the current account may do to another account's relationship, once it is checked. */
    readonly relationships: RelationshipActions | undefined;
    /** Fetches the statuses the store lacks, once the account is checked or for a signed-out visitor. */
    readonly lookup: StatusLookup | undefined;
    /** What went wrong, as the shell's banner shows it. */
    readonly errors: readonly AppError[];
    /** The messages shown over the page. */
    readonly toasts: ToastsState;
    /** The full composer, which the layout shows over the page. */
    readonly composer: ComposerOpener;
    /** The viewer's settings, from this device and their account. */
    readonly preferences: Preferences;
    /** What the page asks the phone top bar to say, and the href to go back to without history. */
    readonly topBar: { current: { readonly title: string; readonly back: string } | undefined };
};

/** What the full composer starts with. */
export type ComposerTarget = {
    /** The account the draft belongs to, if it isn't the current one. */
    readonly accountId?: string;
    /** The saved draft to open, which wins over the one kept for `replyTo` and `quoteOf`. */
    readonly draftId?: string;
    /** The status it answers. Its author is mentioned. */
    readonly replyTo?: Status;
    /** The status it quotes. */
    readonly quoteOf?: Status;
    /** Text it starts with, after any mentions. A draft saved for the same target is shown instead. */
    readonly text?: string;
};

/** Opens the full composer. */
export type ComposerOpener = {
    /** Shows the composer for `target`, in place of one that is already open. */
    open(target?: ComposerTarget): void;
    /** How many times it has closed, so a composer that replaced it can read the draft it saved. */
    readonly closes: number;
};

/** Something that went wrong, shown above the page. */
export type AppError = {
    /** Tells it apart from the other errors shown. */
    readonly id: string;
    readonly message: string;
    /** Tries again, if that may help. */
    readonly retry?: () => void;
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
