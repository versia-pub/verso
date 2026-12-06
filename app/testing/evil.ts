import { v0_7 } from "@versia/protocol";
import { requestTarget } from "../federation/request.ts";
import { type KeyPair, keyPair, metadata } from "../instances/testing.ts";
import type { Network } from "./network.ts";

export type EvilRequest = {
    readonly method?: "GET" | "POST";
    /** Sent as it is if a string, or else as JSON. */
    readonly body?: unknown;
    /** Who the signature claims to be from. Defaults to the evil instance itself. */
    readonly signedBy?: string;
    /** Defaults to the network's time. */
    readonly signedAt?: Date;
};

/**
 * An instance on the network with a valid key of its own, which signs whatever it is told to, to
 * test what an honest-looking peer still can't do.
 */
export type EvilInstance = {
    readonly domain: string;
    /** Sends a request signed with its own key, to `url` on any instance. */
    readonly send: (url: string, request?: EvilRequest) => Promise<Response>;
    /**
     * Responds to GETs to `path` with `body` as JSON and `status`, 200 unless given, signed by
     * itself unless `signed` is false.
     */
    readonly serve: (
        path: string,
        body: unknown,
        options?: { signed?: boolean; status?: number },
    ) => void;
    /** Replaces its key pair, like an instance whose key leaked would. */
    readonly rotateKey: () => Promise<void>;
};

const bytesOf = (body: unknown) =>
    new TextEncoder().encode(typeof body === "string" ? body : JSON.stringify(body));

/** Adds an evil instance at `domain` to the network. It says it supports `extensions`. */
export const addEvilInstance = async (
    network: Network,
    domain: string,
    extensions: readonly string[] = [],
): Promise<EvilInstance> => {
    let pair: KeyPair = await keyPair();
    const served = new Map<string, { body: unknown; signed: boolean; status: number }>();

    network.transport.servers.set(domain, async (request) => {
        const { pathname } = new URL(request.url);
        if (pathname === "/.versia/v0.7/instance") {
            return Response.json(metadata(domain, pair.spki, "ed25519", extensions));
        }

        const entry = served.get(pathname);
        if (!entry) return Response.json({ error: "Not found" }, { status: 404 });

        const body = bytesOf(entry.body);
        const headers = entry.signed
            ? await v0_7.sign(
                {
                    method: request.method,
                    host: domain,
                    target: requestTarget(new URL(request.url)),
                    body,
                },
                pair.privateKey,
                domain,
                network.clock.now(),
            )
            : {};

        return new Response(body, {
            status: entry.status,
            headers: { ...headers, "content-type": "application/vnd.versia+json" },
        });
    });

    return {
        domain,
        send: async (url, request = {}) => {
            const method = request.method ?? (request.body === undefined ? "GET" : "POST");
            const body = request.body === undefined ? new Uint8Array() : bytesOf(request.body);
            const to = new URL(url);
            const headers = await v0_7.sign(
                { method, host: to.hostname, target: requestTarget(to), body },
                pair.privateKey,
                request.signedBy ?? domain,
                request.signedAt ?? network.clock.now(),
            );

            return await network.transport(
                new Request(url, {
                    method,
                    body: method === "GET" ? undefined : body,
                    headers: { ...headers, "content-type": "application/vnd.versia+json" },
                }),
            );
        },
        serve: (path, body, options = {}) => {
            served.set(path, {
                body,
                signed: options.signed ?? true,
                status: options.status ?? 200,
            });
        },
        rotateKey: async () => {
            pair = await keyPair();
        },
    };
};
