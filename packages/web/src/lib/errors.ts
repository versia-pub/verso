import { ApiError } from "./api/mod.ts";

/** The message of a thrown value, which need not be an `Error`. */
export const messageOf = (thrown: unknown): string =>
    thrown instanceof Error ? thrown.message : String(thrown);

/** Whether a request failed with no answer from a working server, rather than with a refusal. */
export const isUnreached = (thrown: unknown): boolean =>
    !(thrown instanceof ApiError) || thrown.status >= 500;

/** What `request` resolves to, or `undefined` when the server answers 404. */
export const ifFound = <T>(request: Promise<T>): Promise<T | undefined> =>
    request.catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 404) return undefined;

        throw error;
    });
