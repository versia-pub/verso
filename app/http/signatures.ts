/**
 * Versia signatures on requests from remote instances, and on the responses to them.
 * @see https://versia.pub/signatures
 * @module
 */
import type { Context as HonoContext } from "@hono/hono";
import { v0_7 } from "@versia/protocol";
import type { Context, KeyStore } from "../kernel/context.ts";
import { checkSignature } from "../kernel/signatures.ts";
import { BadSignature, Defederated } from "../kernel/errors.ts";

/**
 * The request target of a request URL, as sent: everything from the first `/` after `://`. It is
 * sliced as text, since parsing the URL again can change how it is encoded, and the signature
 * covers the exact bytes.
 */
export const requestTargetOf = (url: string): string => {
    const start = url.indexOf("://") + 3;
    return url.slice(url.indexOf("/", start));
};

/** A request with a valid signature: who signed it, the body they signed, and the signature. */
export type SignedRequest = {
    readonly signedBy: string;
    readonly body: Uint8Array<ArrayBuffer>;
    /** As in `Versia-Signature`. */
    readonly signature: string;
};

/**
 * Validates the request's signature, and returns who signed it. When the key Verso has for the
 * signer doesn't verify, the key is fetched again, at most once per `refetchAfterMs`, in case the
 * instance rotated it. A blocked instance is rejected once the headers are validated, before its
 * key is looked up, so Verso never sends it a request. `beforeFetch` runs before a key Verso
 * doesn't have is fetched.
 */
export const verifyRequest = async (
    ctx: Context,
    c: HonoContext,
    beforeFetch?: () => Promise<void>,
): Promise<SignedRequest> => {
    // The host is this instance's own domain, never the `Host` header, which a sender can choose.
    const message = {
        method: c.req.method,
        host: ctx.urls.domain,
        target: requestTargetOf(c.req.url),
        body: new Uint8Array(await c.req.arrayBuffer()),
    };

    const { isBlocked, remoteKeys } = ctx.federation;
    let blocked = false;
    const keys: KeyStore = {
        get: async (ctx, domain) => {
            blocked = await isBlocked(ctx, domain);
            return blocked ? undefined : await remoteKeys.get(ctx, domain, beforeFetch);
        },
        refresh: remoteKeys.refresh,
    };

    const verification = await checkSignature(ctx, keys, message, c.req.raw.headers);
    if (verification.ok) {
        const signature = c.req.header("versia-signature") ?? "";
        return { signedBy: verification.signedBy, body: message.body, signature };
    }
    if (blocked) throw new Defederated();

    throw new BadSignature();
};

/**
 * Signs a response as this instance, over the request's method and target and the response's exact
 * bytes, so the instance that sent the request can tell it came from here unchanged.
 * @see https://versia.pub/signatures
 */
export const signReply = async (
    ctx: Context,
    c: HonoContext,
    response: Response,
): Promise<Response> => {
    const headers = await v0_7.sign(
        {
            method: c.req.method,
            host: ctx.urls.domain,
            target: requestTargetOf(c.req.url),
            body: new Uint8Array(await response.clone().arrayBuffer()),
        },
        (await ctx.federation.instanceKey(ctx)).privateKey,
        ctx.urls.domain,
        ctx.clock.now(),
    );

    for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
    return response;
};
