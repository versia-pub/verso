/**
 * Whether the viewer may search yet.
 * @module
 */
import { can } from "../../access/mod.ts";
import type { CredentialAccount } from "../../api/mod.ts";
import { type ReadApp, readState } from "../timeline/access.ts";
import type { SearchText } from "./query.ts";

/** Loading, failed to load, needs a login, not allowed, or ready to search. */
export type SearchAccess = "loading" | "failed" | "login" | "forbidden" | "ready";

/** The part of the app that decides whether the viewer may search. */
export type SearchApp = ReadApp & {
    readonly session: {
        readonly account: Pick<CredentialAccount, "permissions"> | undefined;
    };
};

/** Whether the viewer can search, is still waiting for what that needs, or can't. */
export const searchAccess = (app: SearchApp): SearchAccess => {
    // Only for what is still loading or failed: its "login" is about reading posts.
    const read = readState(app);
    if (read === "loading" || read === "failed") return read;

    const { signedIn, account } = app.session;
    // The server decides for an account that couldn't be checked.
    if (signedIn && account === undefined) return "ready";

    const anonymous = app.instance?.configuration.permissions.anonymous ?? [];
    if (can("search", signedIn ? account : undefined, anonymous)) return "ready";

    return signedIn ? "forbidden" : "login";
};

/** Whether finding nothing for this kind of text is down to the viewer being a visitor. */
export const needsLogin = (kind: SearchText["kind"], signedIn: boolean): boolean =>
    !signedIn && (kind === "address" || kind === "link");
