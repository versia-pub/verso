/**
 * Loading the account of a profile page, and what the page shows while it loads.
 * @module
 */
import { ApiError, type Client } from "../../api/mod.ts";
import type { Store } from "../../store/store.ts";
import { movedTo } from "./profile-state.ts";

/** The account to look up for the path param of a profile page, like `@bob@b.example`. */
export const acctOf = (param: string): string => param.replace(/^@/, "");

/**
 * Gets the account `acct` into `store`, with the viewer's relationship to it, and to the account
 * it moved to, when `signed`. Gives its id, or undefined when the server has no such account for
 * the viewer.
 */
export const loadProfile = async (
    client: Pick<Client, "accounts">,
    store: Pick<Store, "addAccount" | "addRelationships">,
    acct: string,
    signed: boolean,
    signal?: AbortSignal,
): Promise<string | undefined> => {
    const { accounts } = client;
    const account = await accounts.lookup(acct, { signal }).catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) return undefined;

        throw error;
    });
    if (account === undefined) return undefined;

    const id = store.addAccount(account);
    if (signed) {
        const ids = [id, movedTo(account)?.id].filter((other) => other !== undefined);
        store.addRelationships(await accounts.relationships(ids, { signal }));
    }

    return id;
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

/** The state of the page of `acct`. What was loaded or found for another acct is ignored. */
export const phaseOf = (
    acct: string,
    loadedFor: { readonly acct: string; readonly id: string } | undefined,
    problem: Problem | undefined,
): Phase => {
    const found = problem?.acct === acct ? problem.kind : undefined;
    if (found === "missing") return "missing";
    if (loadedFor?.acct === acct) return "ready";

    return found === "failed" ? "failed" : "loading";
};
