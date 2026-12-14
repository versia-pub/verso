/**
 * Loading the account of a profile page, and what the page shows while it loads.
 * @module
 */
import { type Account, ApiError, type Client } from "../../api/mod.ts";
import type { Store } from "../../store/store.ts";
import { movedTo } from "./profile-state.ts";

/** The account to look up for the path param of a profile page, like `@bob@b.example`. */
export const acctOf = (param: string): string => param.replace(/^@/, "");

/** A profile's account in the store, and the request for the viewer's relationships to it. */
export type LoadedProfile = {
    readonly id: string;
    /** Settles once the relationships are in the store, or rejects if they couldn't be got. */
    readonly relationships: Promise<void>;
};

/**
 * Gets the account `acct` into `store`, and starts getting the viewer's relationship to it, and to
 * the account it moved to, when `signed`. Gives undefined when the server has no such account for
 * the viewer.
 */
export const loadProfile = async (
    client: Pick<Client, "accounts">,
    store: Pick<Store, "addAccount" | "addRelationships">,
    acct: string,
    signed: boolean,
    signal?: AbortSignal,
): Promise<LoadedProfile | undefined> => {
    const { accounts } = client;
    const account = await accounts.lookup(acct, { signal }).catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) return undefined;

        throw error;
    });
    if (account === undefined) return undefined;

    const id = store.addAccount(account);
    if (!signed) return { id, relationships: Promise.resolve() };

    const ids = [id, movedTo(account)?.id].filter((other) => other !== undefined);
    const relationships = accounts.relationships(ids, { signal }).then((found) =>
        store.addRelationships(found)
    );

    return { id, relationships };
};

/** What went wrong loading the account `acct`. */
export type Problem = {
    readonly acct: string;
    /** Missing: the server has no such account for the viewer. Failed: the request failed. */
    readonly kind: "missing" | "failed";
};

/** What a profile page shows. */
export type Phase = "missing" | "loading" | "failed" | "ready";

/** What the page says in `phase`, when it isn't a problem with a way to retry. */
export const phaseMessage = (phase: Phase): string | undefined => {
    if (phase === "loading") return "Loading profile…";
    if (phase === "missing") return "This account doesn't exist, or you can't see it.";

    return undefined;
};

/**
 * Whether a stored account shows while its profile loads. A limited account waits for the
 * viewer's relationship, since those who follow it see it in full.
 */
export const showsEarly = (account: Account, relationshipKnown: boolean): boolean =>
    account.limited !== true || relationshipKnown;

/**
 * The id of the account a page of `acct` shows: the one loaded for it, else the stored one. What
 * was loaded for another acct is ignored.
 */
export const shownIdOf = (
    acct: string,
    loadedFor: { readonly acct: string; readonly id: string } | undefined,
    cachedId: string | undefined,
): string | undefined => loadedFor?.acct === acct ? loadedFor.id : cachedId;

/**
 * The state of the page of `acct`. What was loaded or found for another acct is ignored. A stored
 * account, `cached`, makes it ready while the account loads, and a failure to load then isn't shown.
 */
export const phaseOf = (
    acct: string,
    loadedFor: { readonly acct: string; readonly id: string } | undefined,
    problem: Problem | undefined,
    cached = false,
): Phase => {
    const found = problem?.acct === acct ? problem.kind : undefined;
    if (found === "missing") return "missing";
    if (loadedFor?.acct === acct || cached) return "ready";

    return found === "failed" ? "failed" : "loading";
};
