/**
 * Sending requests to an instance's client API, and reading what it answers.
 * @module
 */
import type { z } from "zod";

/** A query's values. `undefined` and `null` leave a key out, and arrays are sent as `key[]`. */
export type Query = Readonly<
    Record<string, string | number | boolean | readonly string[] | undefined | null>
>;

/**
 * A form field's value. Objects and arrays are sent with Rails-style names, like `a[b]` and `a[0]`.
 */
export type FormValue =
    | string
    | number
    | boolean
    | Blob
    | undefined
    | null
    | readonly FormValue[]
    | { readonly [key: string]: FormValue };

/** A form's values, for bodies with files. `undefined` and `null` leave a field out. */
export type Form = { readonly [key: string]: FormValue };

/** What every method takes, last. */
export type CallOptions = {
    /** Cancels the request. */
    readonly signal?: AbortSignal;
};

/** What a request sends, beside its method and path. */
export type RequestOptions = CallOptions & {
    readonly query?: Query;
    /** Headers to send besides the ones every request has, by name. */
    readonly headers?: Readonly<Record<string, string>>;
    /** Sent as JSON. */
    readonly json?: unknown;
    /** Sent as `multipart/form-data`. */
    readonly form?: Form;
    /** Sent as `application/x-www-form-urlencoded`, as OAuth's endpoints expect. */
    readonly urlencoded?: Readonly<Record<string, string | undefined>>;
};

/**
 * A response that isn't a success, with the error the instance gave. Instances give
 * `{ "error": "…" }`, with `error_description` when there is more to say, and Verso adds `details`
 * when a request doesn't validate.
 */
export class ApiError extends Error {
    override readonly name = "ApiError";

    constructor(
        readonly status: number,
        readonly error: string,
        readonly description: string | undefined,
        /** The problems with each field, by its path, when the request didn't validate. */
        readonly details: Readonly<Record<string, readonly string[]>> | undefined,
    ) {
        super(
            description === undefined
                ? `${status}: ${error}`
                : `${status}: ${error}: ${description}`,
        );
    }
}

/** A success whose body isn't what the method gives, like when the URL isn't a Versia instance. */
export class UnexpectedResponse extends Error {
    override readonly name = "UnexpectedResponse";

    constructor(readonly status: number, readonly issues: readonly z.core.$ZodIssue[]) {
        super(`The ${status} response isn't what was expected: ${issues[0]?.message ?? "no body"}`);
    }
}

/**
 * A path with each value put in it escaped, so an id or emoji can't change which route it is.
 * @example path`/api/v1/statuses/${id}/reactions/${emoji}`
 */
export const path = (strings: TemplateStringsArray, ...values: readonly string[]): string =>
    strings.reduce((whole, string, i) => whole + encodeURIComponent(values[i - 1]) + string);

/** The error a failed response gives, with its status's name if its body isn't one. */
const errorOf = async (response: Response): Promise<ApiError> => {
    const body = await response.json().catch(() => undefined);
    const error = typeof body?.error === "string" ? body.error : response.statusText;

    return new ApiError(
        response.status,
        error || String(response.status),
        typeof body?.error_description === "string" ? body.error_description : undefined,
        typeof body?.details === "object" ? body.details : undefined,
    );
};

/** A body's fields, without those left out. */
const given = <T>(fields: Readonly<Record<string, T | undefined | null>>): [string, T][] =>
    Object.entries(fields).filter((field): field is [string, T] => field[1] != null);

/**
 * `form` as form data, with each nested field named for its path, like `source[privacy]`. A list of
 * files is named `name[]`, as servers read several files under one name.
 */
const formData = (form: Form): FormData => {
    const data = new FormData();
    const add = (name: string, value: FormValue) => {
        if (value === undefined || value === null) return;

        if (value instanceof Blob) data.append(name, value);
        else if (Array.isArray(value) && value.every((item) => item instanceof Blob)) {
            for (const file of value) data.append(`${name}[]`, file);
        } else if (typeof value !== "object") data.append(name, String(value));
        else for (const [key, item] of Object.entries(value)) add(`${name}[${key}]`, item);
    };

    for (const [name, value] of Object.entries(form)) add(name, value);

    return data;
};

/** Sends requests to one instance, as one user or app, or as nobody. */
export class Http {
    constructor(
        readonly url: URL,
        readonly token: string | undefined,
        private readonly fetch: typeof globalThis.fetch,
    ) {}

    /** Sends a request to `to`, a path or a URL on the instance. Throws if it isn't a success. */
    async send(method: string, to: string | URL, options: RequestOptions = {}): Promise<Response> {
        const url = new URL(to, this.url);
        // Pages link to URLs the instance chose; the token must go nowhere else.
        if (url.origin !== this.url.origin) throw new Error(`${url} isn't on ${this.url.origin}`);

        for (const [key, value] of given(options.query ?? {})) {
            if (typeof value !== "object") url.searchParams.set(key, String(value));
            else for (const item of value) url.searchParams.append(`${key}[]`, item);
        }

        const headers = new Headers({ accept: "application/json" });
        if (this.token !== undefined) headers.set("authorization", `Bearer ${this.token}`);
        for (const [name, value] of Object.entries(options.headers ?? {})) headers.set(name, value);

        let body: BodyInit | undefined;
        if (options.json !== undefined) {
            headers.set("content-type", "application/json");
            body = JSON.stringify(options.json);
        } else if (options.form !== undefined) {
            body = formData(options.form);
        } else if (options.urlencoded !== undefined) {
            body = new URLSearchParams(given(options.urlencoded));
        }

        const response = await this.fetch(url, { method, headers, body, signal: options.signal });
        if (!response.ok) throw await errorOf(response);

        return response;
    }

    /** Sends a request, and reads its body as `schema` says it is. */
    async json<S extends z.ZodType>(
        schema: S,
        method: string,
        to: string | URL,
        options?: RequestOptions,
    ): Promise<z.output<S>> {
        const response = await this.send(method, to, options);

        return await parse(schema, response);
    }
}

/** Reads `response`'s body as `schema` says it is. */
export const parse = async <S extends z.ZodType>(
    schema: S,
    response: Response,
): Promise<z.output<S>> => {
    const parsed = schema.safeParse(await response.json().catch(() => undefined));
    if (!parsed.success) throw new UnexpectedResponse(response.status, parsed.error.issues);

    return parsed.data;
};
