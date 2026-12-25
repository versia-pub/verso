/**
 * Whether the viewer has lists, and what a list's page or their index can show.
 * @module
 */
import { can } from "../../access/mod.ts";
import type { CredentialAccount } from "../../api/mod.ts";
import type { LoadStatus } from "../../load/task.svelte.ts";
import { type ReadApp, type ReadState, readState } from "../timeline/access.ts";
import type { ListsState } from "./lists-state.svelte.ts";

type ListsApp = {
    readonly lists: ListsState | undefined;
    readonly session: {
        readonly account: Pick<CredentialAccount, "permissions"> | undefined;
    };
};

/** The viewer's lists, if their account is running and may have any. */
export const viewerLists = ({ lists, session }: ListsApp): ListsState | undefined =>
    can("owner:list", session.account, []) ? lists : undefined;

export type ListPhase = "signed-out" | "loading" | "ready" | "missing" | "failed";

/** What decides what a list's page or their index shows. */
export type ListLookup = {
    readonly signedOut: boolean;
    readonly access: ReadState;
    /** Whether the account may not have lists. */
    readonly forbidden: boolean;
    /** The load of the lists, once there are any to load. */
    readonly status: LoadStatus | undefined;
    /** Whether what the page shows is loaded. */
    readonly known: boolean;
    /** Whether a load has answered since the page asked, as its list may be a new one. */
    readonly looked: boolean;
};

type LookupApp = ListsApp & ReadApp;

/** The part of a `ListLookup` that the app knows, the same for every page. */
export const listsLookup = (
    app: LookupApp,
): Pick<ListLookup, "signedOut" | "access" | "forbidden" | "status"> => {
    const lists = viewerLists(app);

    return {
        signedOut: !app.session.loading && !app.session.signedIn,
        access: readState(app),
        forbidden: app.lists !== undefined && lists === undefined,
        status: lists?.task.status,
    };
};

export const listPhase = (lookup: ListLookup): ListPhase => {
    const { signedOut, access, forbidden, status, known, looked } = lookup;
    if (signedOut) return "signed-out";
    if (known) return "ready";
    if (forbidden) return "missing";
    if (access === "failed" || status === "failed") return "failed";

    return status === "ready" && looked ? "missing" : "loading";
};
