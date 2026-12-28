import { ApiError } from "../../api/mod.ts";

/**
 * Why a list wasn't made, if trying again can't help. A valid name is only refused when there are
 * too many lists.
 */
export const notMade = (thrown: unknown): string | undefined =>
    thrown instanceof ApiError && thrown.status === 422
        ? "You can have up to 50 lists. Delete one to make another."
        : undefined;
