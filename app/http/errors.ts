import type { ContentfulStatusCode } from "@hono/hono/utils/http-status";

/**
 * An error a request ends in, returned to the client in Mastodon's shape: `{ "error": ...,
 * "error_description": ... }`. Anything else thrown is a 500.
 */
export class HttpError extends Error {
    constructor(
        readonly status: ContentfulStatusCode,
        message: string,
        readonly description?: string,
    ) {
        super(message);
    }

    /** The response body. */
    toJSON(): Record<string, unknown> {
        return { error: this.message, error_description: this.description };
    }
}

export class BadRequest extends HttpError {
    constructor(description?: string) {
        super(400, "Bad request", description);
    }
}

/** No valid access token, where a route needs one. */
export class Unauthorized extends HttpError {
    constructor() {
        super(401, "The access token is invalid");
    }
}

/** A request to a route that only remote instances call, without a valid Versia signature. */
export class BadSignature extends HttpError {
    constructor() {
        super(401, "The signature is missing or invalid");
    }
}

/** A signed request from an instance Verso doesn't federate with. */
export class Defederated extends HttpError {
    constructor() {
        super(403, "This instance doesn't federate with yours");
    }
}

/** The access token lacks the scope a route needs. */
export class Forbidden extends HttpError {
    constructor() {
        super(403, "This action is outside the authorized scopes");
    }
}

/** The caller's roles don't allow what a route does. */
export class NotPermitted extends HttpError {
    constructor(description?: string) {
        super(403, "This action is not allowed", description);
    }
}

/** The caller's user is suspended. The message is Mastodon's. */
export class LoginDisabled extends HttpError {
    constructor() {
        super(403, "Your login is currently disabled");
    }
}

export class NotFound extends HttpError {
    constructor(description?: string) {
        super(404, "Record not found", description);
    }
}

/** Something that is gone for good, like a deleted entity Verso remembers. */
export class Gone extends HttpError {
    constructor() {
        super(410, "Gone");
    }
}

export class ContentTooLarge extends HttpError {
    constructor() {
        super(413, "Content too large");
    }
}

/** A write whose `If-Match` names a version that is no longer the current one. */
export class PreconditionFailed extends HttpError {
    constructor() {
        super(412, "Precondition failed", "Something else changed this since it was read");
    }
}

/** Over the rate limit. The response's headers say when to come back. */
export class TooManyRequests extends HttpError {
    constructor() {
        super(429, "Too many requests");
    }
}

/** The server can't serve the request now, but may soon. The message is Mastodon's. */
export class ServiceUnavailable extends HttpError {
    constructor() {
        super(503, "There was a temporary problem serving your request, please try again");
    }
}

export class UnsupportedMediaType extends HttpError {
    constructor(description?: string) {
        super(415, "Unsupported media type", description);
    }
}

/** Input of the right shape that names something Verso can't act on, like an unknown emoji. */
export class Unprocessable extends HttpError {
    constructor(description: string) {
        super(422, "Validation failed", description);
    }
}

/** An app's own token, where a route acts for a user. Mastodon responds 422 here. */
export class UserRequired extends HttpError {
    constructor() {
        super(422, "This method requires an authenticated user");
    }
}

/** Input that doesn't match a route's schemas. `details` lists the problems by field path. */
export class ValidationFailed extends HttpError {
    constructor(readonly details: Record<string, string[]>) {
        super(422, "Validation failed");
    }

    override toJSON(): Record<string, unknown> {
        return { ...super.toJSON(), details: this.details };
    }
}
