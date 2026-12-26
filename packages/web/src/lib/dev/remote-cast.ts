/**
 * The cast of the second dev instance, `remote.test`, which the browser reaches through the dev
 * server's control server.
 * @module
 */
import { z } from "zod";
import { type Cast, createCast } from "./cast.ts";
import { remoteDomain, remoteOrigin } from "./domains.ts";
import { createPhotos } from "./photos.ts";
import type { SignIn } from "./sign-in.ts";

const Token = z.object({ token: z.string() });

/** A `fetch` that sends requests to the second instance through the control server at `control`. */
export const throughControl = (
    control: string,
    fetchPage: typeof fetch = fetch,
): typeof fetch =>
async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin !== remoteOrigin) throw new TypeError(`${url.origin} isn't ${remoteOrigin}`);

    const hasBody = request.method !== "GET" && request.method !== "HEAD";

    return await fetchPage(`${control}/remote${url.pathname}${url.search}`, {
        method: request.method,
        headers: request.headers,
        body: hasBody ? await request.arrayBuffer() : undefined,
        redirect: request.redirect,
        signal: request.signal,
    });
};

/** Signs in on the second instance through the control server at `control`. */
export const signInThrough =
    (control: string, fetchPage: typeof fetch = fetch): SignIn => async (username) => {
        const response = await fetchPage(`${control}/token/${encodeURIComponent(username)}`, {
            method: "POST",
        });
        if (!response.ok) {
            throw new Error(
                `The control server couldn't sign ${username} in on ${remoteDomain}: ${await response
                    .text()}`,
            );
        }

        return Token.parse(await response.json()).token;
    };

/** The cast on the second instance, reached through the control server at `control`. */
export const createRemoteCast = (control: string, fetchPage: typeof fetch = fetch): Cast =>
    createCast({
        origin: remoteOrigin,
        signIn: signInThrough(control, fetchPage),
        photos: createPhotos(control, fetchPage),
        fetch: throughControl(control, fetchPage),
    });
