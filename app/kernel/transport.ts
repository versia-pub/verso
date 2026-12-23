import denoConfig from "../../deno.json" with { type: "json" };

/**
 * Sends an HTTP request to another server and resolves with its response, or rejects when the
 * server can't be reached, like `fetch`. Every outgoing request goes through it, so tests can
 * replace the network.
 */
export type Transport = (request: Request) => Promise<Response>;

/** How Verso names itself to other servers, with its address, so their admins can find it. */
export const userAgent = (origin: string): string => `Verso/${denoConfig.version} (+${origin})`;

/**
 * A signal that aborts after `timeoutMs`, with a `TimeoutError`, or when `signal` aborts, whichever
 * comes first.
 */
export const timeoutSignal = (timeoutMs: number, signal?: AbortSignal): AbortSignal =>
    signal
        ? AbortSignal.any([AbortSignal.timeout(timeoutMs), signal])
        : AbortSignal.timeout(timeoutMs);

/**
 * `transport`, with every request given up on after `timeoutMs`, or when its own signal aborts, so
 * a server that hangs can't hold what waits for it.
 */
export const timedTransport = (transport: Transport, timeoutMs: number): Transport => (request) =>
    transport(new Request(request, { signal: timeoutSignal(timeoutMs, request.signal) }));

/**
 * `transport`, with every request given up on unless it is answered within `timeoutMs`. The
 * response's body may take longer, as one passed on to a client is read at the client's speed.
 */
export const answeredTransport =
    (transport: Transport, timeoutMs: number): Transport => async (request) => {
        const late = new AbortController();
        const timer = setTimeout(
            () =>
                late.abort(new DOMException("The server took too long to answer", "TimeoutError")),
            timeoutMs,
        );

        try {
            const signal = AbortSignal.any([late.signal, request.signal]);
            return await transport(new Request(request, { signal }));
        } finally {
            clearTimeout(timer);
        }
    };
