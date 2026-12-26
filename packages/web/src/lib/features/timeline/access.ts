/**
 * Whether a timeline page can show posts yet.
 * @module
 */
import { can } from "../../access/mod.ts";

/** Loading, failed to load, needs a login, or ready to show posts. */
export type ReadState = "loading" | "failed" | "login" | "ready";

/** The part of the app that decides what a timeline page may show. */
export type ReadApp = {
    readonly session: { readonly loading: boolean; readonly signedIn: boolean };
    readonly instance:
        | {
            readonly configuration: {
                readonly permissions: { readonly anonymous: readonly string[] };
            };
        }
        | undefined;
    readonly client: unknown;
    readonly errors: readonly unknown[];
};

/** Whether the page can show posts, is still waiting for what it needs, or can't get it. */
export const readState = (app: ReadApp): ReadState => {
    const { session, instance, client, errors } = app;
    if (session.loading) return "loading";

    if (session.signedIn) {
        if (client !== undefined) return "ready";

        return errors.length > 0 ? "failed" : "loading";
    }

    if (instance === undefined) return errors.length > 0 ? "failed" : "loading";

    return can("read:note", undefined, instance.configuration.permissions.anonymous)
        ? "ready"
        : "login";
};
