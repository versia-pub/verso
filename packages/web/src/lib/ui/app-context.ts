/**
 * What the layout shares with the pages below it.
 * @module
 */
import { getContext, setContext } from "svelte";
import type { Instance } from "../api/mod.ts";
import type { Session } from "../session/state.svelte.ts";

/** The session and the instance, which are read as they change. */
export type App = {
    readonly session: Session;
    /** The instance, once it has answered. */
    readonly instance: Instance | undefined;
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
