/**
 * Signing in as any username through the development login, without touching the app's own
 * session.
 * @module
 */
import { createClient, createPkce } from "../api/mod.ts";
import { clientId } from "../session/context.ts";
import { randomState, redirectUri, scopes } from "../session/login.ts";

/** GETs a page, follows its redirects and gives the URL it ended at. */
export type Visit = (url: URL) => Promise<string>;

/** Gives the access token of the account `username`, which is made if it is new. */
export type SignIn = (username: string) => Promise<string>;

/** Why a development sign-in didn't finish. */
export class SignInError extends Error {
    override readonly name = "SignInError";
}

/** Goes to the dev login's form and gives its `state`. */
const beginLogin = async (visit: Visit, authorization: URL): Promise<string> => {
    const form = new URL(await visit(authorization));

    if (form.pathname === "/oauth/authorize") {
        throw new SignInError(
            "The instance has several issuers, so it asks which to log in with. " +
                "The development login must be the only one.",
        );
    }
    if (form.pathname !== "/oauth/dev-login") {
        throw new SignInError(
            `The development login is off: the instance sent the login to ${form.href}.`,
        );
    }

    const state = form.searchParams.get("state");
    if (state === null) throw new SignInError("The development login's form has no state.");

    return state;
};

/** Sends the username to the instance's callback and gives the code it answers with. */
const finishLogin = async (
    visit: Visit,
    origin: string,
    login: { readonly state: string; readonly username: string },
    appState: string,
): Promise<string> => {
    const callback = new URL("/oauth/callback", origin);
    callback.searchParams.set("state", login.state);
    callback.searchParams.set("username", login.username);

    const back = new URL(await visit(callback));
    if (back.pathname !== "/oauth/web-callback") {
        throw new SignInError(
            `The login for ${login.username} ended at ${back.href}, not the app.`,
        );
    }

    const params = back.searchParams;
    const error = params.get("error");
    if (error !== null) {
        const description = params.get("error_description");

        throw new SignInError(
            `The login for ${login.username} failed: ${
                description === null ? error : `${error}: ${description}`
            }`,
        );
    }
    if (params.get("state") !== appState) {
        throw new SignInError(`The answer for ${login.username} isn't to this sign-in.`);
    }

    const code = params.get("code");
    if (code === null) throw new SignInError(`The answer for ${login.username} has no code.`);

    return code;
};

/**
 * A function that signs in as a username at the instance at `origin`, with `visit` to load its
 * pages. The login is kept in one cookie, so sign-ins run one after another, and one that fails
 * doesn't stop the next.
 */
export const createSignIn = (
    options: { readonly origin: string; readonly visit: Visit; readonly fetch?: typeof fetch },
): SignIn => {
    const { origin, visit } = options;
    const client = createClient(origin, { fetch: options.fetch });
    let queue: Promise<unknown> = Promise.resolve();

    const signIn = async (username: string): Promise<string> => {
        const { verifier, challenge } = await createPkce();
        const appState = randomState();
        const redirect = redirectUri({ origin });

        const state = await beginLogin(
            visit,
            client.oauth.authorizationUrl({
                client_id: clientId,
                redirect_uri: redirect,
                scopes,
                state: appState,
                code_challenge: challenge,
            }),
        );
        const code = await finishLogin(visit, origin, { state, username }, appState);
        const token = await client.oauth.exchangeCode(
            { client_id: clientId },
            { code, redirect_uri: redirect, code_verifier: verifier },
        );

        return token.access_token;
    };

    return (username) => {
        const result = queue.then(() => signIn(username));
        queue = result.catch(() => {});

        return result;
    };
};
