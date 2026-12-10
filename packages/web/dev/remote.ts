/**
 * Access to `remote.test`, the second instance of the dev server, from outside the browser.
 * @module
 */
import { remoteDomain, remoteOrigin } from "../src/lib/dev/domains.ts";
import { createSignIn, type SignIn, type Visit } from "../src/lib/dev/sign-in.ts";
import { devNetwork } from "./network.ts";

/** How to reach the second instance, and sign in on it. */
export type RemoteAccess = {
    readonly origin: string;
    readonly fetch: typeof fetch;
    readonly signIn: SignIn;
};

const maxRedirects = 10;

/**
 * Follows redirects and replays the cookies the pages set, as the dev login's do, and gives the URL
 * it ended at.
 */
export const visitWith = (fetchPage: typeof fetch): Visit => {
    const cookies = new Map<string, string>();

    return async (start) => {
        let url = start;

        for (let hops = 0; hops <= maxRedirects; hops++) {
            const headers = new Headers();
            if (cookies.size > 0) {
                headers.set(
                    "cookie",
                    [...cookies].map(([name, value]) => `${name}=${value}`).join("; "),
                );
            }

            const response = await fetchPage(url, { headers, redirect: "manual" });
            await response.body?.cancel();

            for (const cookie of response.headers.getSetCookie()) {
                const [pair, ...attributes] = cookie.split(";").map((part) => part.trim());
                const [name, ...value] = pair.split("=");
                const gone = value.length === 0 || value.join("=") === "" ||
                    attributes.some((attribute) => /^max-age=0$/i.test(attribute));

                if (gone) cookies.delete(name);
                else cookies.set(name, value.join("="));
            }

            const location = response.headers.get("location");
            if (response.status < 300 || response.status >= 400 || location === null) {
                return url.href;
            }

            url = new URL(location, url);
        }

        throw new Error(`${start.href} redirected more than ${maxRedirects} times`);
    };
};

/** Reaches the second instance, which listens on `port`. */
export const remoteAccess = (port: number): RemoteAccess => {
    const fetchPage = devNetwork({ [remoteDomain]: port });

    return {
        origin: remoteOrigin,
        fetch: fetchPage,
        signIn: createSignIn({
            origin: remoteOrigin,
            visit: visitWith(fetchPage),
            fetch: fetchPage,
        }),
    };
};
