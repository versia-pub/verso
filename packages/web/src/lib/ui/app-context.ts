/**
 * What the layout shares with the pages below it.
 * @module
 */
import { getContext, setContext } from "svelte";
import type { Client, Instance } from "../api/mod.ts";
import type { LiveState } from "../live/state.svelte.ts";
import type { Session } from "../session/state.svelte.ts";
import type { StatusActions } from "../store/actions.ts";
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
    /** What the current account may do to a status, once the account is checked. */
    readonly actions: StatusActions | undefined;
    /** What went wrong, as the shell's banner shows it. */
    readonly errors: readonly AppError[];
    /** The messages shown over the page. */
    readonly toasts: ToastsState;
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
