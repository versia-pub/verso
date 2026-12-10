/**
 * A fake network for the instances of a dev server: a request to an instance's domain goes to the
 * port it listens on, whatever the scheme the instance names itself with.
 * @module
 */

/** A `fetch` that answers requests to the domains in `ports` from the instance on that port. */
export const devNetwork =
    (ports: Readonly<Record<string, number>>): typeof fetch => async (input, init) => {
        const request = new Request(input, init);
        const url = new URL(request.url);
        const port = ports[url.hostname];
        if (port === undefined) throw new TypeError(`No dev instance answers at ${url.hostname}`);

        url.protocol = "http:";
        url.hostname = "localhost";
        url.port = String(port);

        const hasBody = request.method !== "GET" && request.method !== "HEAD";

        return await fetch(url, {
            method: request.method,
            headers: request.headers,
            body: hasBody ? await request.arrayBuffer() : undefined,
            redirect: request.redirect,
            signal: request.signal,
        });
    };
