/**
 * Logging in with OAuth and PKCE, as the public app `verso-web`.
 * @see https://www.rfc-editor.org/rfc/rfc7636
 * @module
 */
import { z } from "zod";
import { createPkce } from "../api/mod.ts";
import { addAccount } from "./accounts.ts";
import { clientFor, clientId, type SessionContext } from "./context.ts";
import { type Stored, stored } from "./stored.ts";

/** Why a login didn't finish. */
export class LoginError extends Error {
    override readonly name = "LoginError";
}

/** What the web app asks to do as the user. */
export const scopes = [
    "read",
    "write",
    "follow",
    "push",
    "profile",
    "admin:read",
    "admin:write",
] as const;
const key = "verso.pendingLogin";

const Pending = z.object({ state: z.string(), verifier: z.string(), returnTo: z.string() });

const pendingLogin = (context: SessionContext): Stored<z.infer<typeof Pending> | undefined> =>
    stored(context.pending, key, Pending.optional(), undefined);

/** Where the instance sends the user back to. */
export const redirectUri = (context: Pick<SessionContext, "origin">): string =>
    `${context.origin}/oauth/web-callback`;

/** A random string for `state`, in base64url. */
export const randomState = (): string =>
    btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
        .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");

/**
 * A path on this site, or `/` for anything else, so a login can't send the user elsewhere. It is
 * resolved as a URL because the parser reads `/\host` and `/\t/host` as `//host`.
 */
const sameOriginPath = (path: string): string => {
    const base = "http://verso.invalid";
    const url = new URL(path, base);
    if (!path.startsWith("/") || url.origin !== base) return "/";
    if (url.pathname === "/oauth/web-callback") return "/";

    return url.pathname + url.search + url.hash;
};

/** The pending login, which is cleared as it is read. Nothing if there is none or it's unreadable. */
const takePending = (context: SessionContext): z.infer<typeof Pending> | undefined => {
    const pending = pendingLogin(context);
    const value = pending.get();
    pending.remove();

    return value;
};

/** Starts a login that ends back at `returnTo`, and gives the page to send the user to. */
export const startLogin = async (context: SessionContext, returnTo: string): Promise<URL> => {
    const { verifier, challenge } = await createPkce();
    const state = randomState();

    pendingLogin(context).set({ state, verifier, returnTo });

    return clientFor(context).oauth.authorizationUrl({
        client_id: clientId,
        redirect_uri: redirectUri(context),
        scopes,
        state,
        code_challenge: challenge,
    });
};

/**
 * Finishes the login the user came back from: stores the account, makes it current, and gives the
 * path to go on to.
 */
export const finishLogin = async (
    context: SessionContext,
    callbackUrl: string | URL,
): Promise<string> => {
    const params = new URL(callbackUrl).searchParams;
    const pending = takePending(context);

    if (pending === undefined) throw new LoginError("There is no login in progress.");
    if (params.get("state") !== pending.state) {
        throw new LoginError("The answer doesn't belong to this login.");
    }

    const error = params.get("error");
    if (error !== null) {
        const description = params.get("error_description");

        throw new LoginError(description === null ? error : `${error}: ${description}`);
    }

    const code = params.get("code");
    if (code === null) throw new LoginError("The answer has no code.");

    const token = await clientFor(context).oauth.exchangeCode(
        { client_id: clientId },
        { code, redirect_uri: redirectUri(context), code_verifier: pending.verifier },
    );
    const account = await clientFor(context, token.access_token).accounts.verifyCredentials();

    addAccount(context, { id: account.id, acct: account.acct, token: token.access_token });

    return sameOriginPath(pending.returnTo);
};
