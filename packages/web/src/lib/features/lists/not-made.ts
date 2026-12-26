import { ApiError } from "../../api/mod.ts";

/** Says why a list wasn't made. A valid name is only refused when there are too many lists. */
export const notMade = (thrown: unknown): string =>
    thrown instanceof ApiError && thrown.status === 422
        ? "You can have up to 50 lists. Delete one to make another."
        : "Couldn't make the list. Try again.";
